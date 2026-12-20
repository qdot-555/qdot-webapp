import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";
import {
  acceptTaskDelegation,
  createTaskDelegation,
  revokeTaskDelegation,
  type LifecycleDb,
} from "@/lib/tasks/delegation-service";

// N-level and multi-collaborator delegation, on real PostgreSQL. Trees are built through the
// real lifecycle (create, then the recipient's admin accepts); status writes, reads and
// neighbour lists go through the real routes. For every topology:
// - one canonical task row, task count unchanged;
// - a status write from the root, an intermediate org or a leaf is read the same by every
//   live participant;
// - each org's neighbour list is its incoming edge and its own direct children only;
// - revoking an edge removes that subtree; every other branch keeps access;
// - no upstream identity beyond the immediate neighbour leaks to a deep participant.
// Plus concurrency: duplicate delegation to the same org, sibling accept/revoke, and parent
// revocation racing a deep child's acceptance or creation.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));

const CHAIN10 = Array.from({ length: 11 }, (_, i) => `N${i}`); // N0 (owner) → N1 → … → N10
const PARALLEL = ["P1", "P2", "P3", "P4", "P5"];
const TREE = ["B", "C", "D", "E", "F"];
const EXTRA = ["Z", "S1", "S2", "R1", "R2", "R3", "R4", "R5", "R6", "Y"];
const ORG_KEYS = ["A", ...CHAIN10, ...PARALLEL, ...TREE, ...EXTRA];

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
const boards: Record<string, Awaited<ReturnType<typeof seedBoard>>> = {};
const COL: Record<string, { todo: string; doing: string; done: string }> = {};

const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
const as = (org: string) => { h.user = { id: orgs[org].adminUserId, email: `${org}@example.test` }; };

/** A board owned by `owner` with Todo / In Progress / Done. */
async function boardFor(owner: string) {
  if (!boards[owner]) {
    boards[owner] = await seedBoard(db.raw, orgs[owner].orgId);
    const b = boards[owner];
    const doing = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${b.boardId}, 'In Progress', 1, 'active') returning id`)[0].id;
    const done = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${b.boardId}, 'Done', 2, 'done') returning id`)[0].id;
    COL[owner] = { todo: b.columnId, doing, done };
  }
  return boards[owner];
}

/** Builds edges [by, to] in order through create + accept (child edges under `by`'s incoming edge); returns to→edge id. */
async function build(owner: string, edges: Array<[string, string]>) {
  const b = await boardFor(owner);
  const title = `Topology ${crypto.randomUUID().slice(0, 8)}`;
  const taskId = await b.newTask(title);
  const edgeOf: Record<string, string> = {};
  const { db: store } = await import("@/data/store");
  for (const [by, to] of edges) {
    const created = await createTaskDelegation(store as unknown as LifecycleDb, {
      taskId,
      actorUserId: orgs[by].adminUserId,
      targetOrgId: orgs[to].orgId,
      parentDelegationId: by === owner ? null : edgeOf[by],
    });
    if (!created.ok) throw new Error(`create ${by}→${to}: ${created.code}`);
    const accepted = await acceptTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: created.data.id, actorUserId: orgs[to].adminUserId });
    if (!accepted.ok) throw new Error(`accept ${by}→${to}: ${accepted.code}`);
    edgeOf[to] = created.data.id;
  }
  return { taskId, title, edgeOf, cols: COL[owner] };
}

async function readStatus(org: string, taskId: string) {
  as(org);
  const { GET } = await import("@/app/api/tasks/[taskId]/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  const text = await res.text();
  return { status: res.status, columnId: res.status === 200 ? JSON.parse(text).task.columnId : null, text };
}
async function writeStatus(org: string, taskId: string, columnId: string) {
  as(org);
  const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
  return ((await PATCH(req({ columnId }), { params: Promise.resolve({ taskId }) })) as Response).status;
}
async function neighbourEdges(org: string, taskId: string) {
  as(org);
  const { GET } = await import("@/app/api/tasks/[taskId]/delegations/route");
  const res = (await GET(req(), { params: Promise.resolve({ taskId }) })) as Response;
  const body = res.status === 200 ? await res.json() : null;
  const key = (id: string) => ORG_KEYS.find((k) => orgs[k].orgId === id) ?? "?";
  return {
    status: res.status,
    edges: ((body?.delegations ?? []) as Array<{ delegatedByOrgId: string; delegatedToOrgId: string }>).map((d) => `${key(d.delegatedByOrgId)}>${key(d.delegatedToOrgId)}`).sort(),
  };
}
const taskCount = async (title: string) => Number((await db.raw`select count(*)::int n from tasks where title = ${title}`)[0].n);

/** Every live participant reads `columnId`; every non-participant gets no access. */
async function expectStatusEverywhere(taskId: string, columnId: string, live: string[], gone: string[]) {
  for (const org of live) expect((await readStatus(org, taskId)).columnId, `${org} reads the status`).toBe(columnId);
  for (const org of gone) expect((await readStatus(org, taskId)).status, `${org} has no access`).toBe(404);
}

/** Each org sees its incoming edge and its direct children only. */
async function expectNeighbours(taskId: string, owner: string, edges: Array<[string, string]>, live: string[]) {
  for (const org of live) {
    const expected = edges
      .filter(([by, to]) => (to === org || by === org) && (live.includes(to)))
      .map(([by, to]) => `${by}>${to}`)
      .sort();
    expect((await neighbourEdges(org, taskId)).edges, `${org}'s neighbours`).toEqual(expected);
  }
  void owner;
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ORG_KEYS);
  const links: Array<[string, string]> = [
    ...CHAIN10.slice(0, -1).map((k, i) => [k, CHAIN10[i + 1]] as [string, string]),
    ...PARALLEL.map((p) => ["A", p] as [string, string]),
    ["A", "B"], ["A", "C"], ["B", "D"], ["B", "E"], ["C", "F"],
    ["B", "C"], ["C", "D"], ["D", "E"], // the depth-4 chain A→B→C→D→E
    ["A", "Z"], ["A", "S1"], ["A", "S2"],
    ["A", "R1"], ["R1", "R2"], ["R2", "R3"], ["R3", "R4"], ["R4", "R5"], ["R5", "R6"],
  ];
  for (const [s, t] of links) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
});
afterAll(() => db.end());

describe("chains", () => {
  it("A→B→C→D→E (depth 4): root, middle and leaf status writes are read by all; middle revocation cuts only the subtree", async () => {
    const edges: Array<[string, string]> = [["A", "B"], ["B", "C"], ["C", "D"], ["D", "E"]];
    const { taskId, title, edgeOf, cols } = await build("A", edges);
    const all = ["A", "B", "C", "D", "E"];
    for (const [writer, col] of [["A", cols.doing], ["C", cols.done], ["E", cols.todo]] as const) {
      expect(await writeStatus(writer, taskId, col)).toBe(200);
      await expectStatusEverywhere(taskId, col, all, ["Y"]);
    }
    await expectNeighbours(taskId, "A", edges, all);
    // A deep participant learns nothing beyond its immediate upstream.
    const leaf = await readStatus("E", taskId);
    for (const far of ["A", "B", "C"]) {
      expect(leaf.text).not.toContain(orgs[far].orgId);
      expect(leaf.text).not.toContain(`"Org ${far}"`);
    }
    // Revoke the middle edge C→D (by C's admin): D and E lose access; A, B, C keep it.
    const { db: store } = await import("@/data/store");
    expect((await revokeTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: edgeOf.D, actorUserId: orgs.C.adminUserId })).ok).toBe(true);
    expect(await writeStatus("B", taskId, cols.doing)).toBe(200);
    await expectStatusEverywhere(taskId, cols.doing, ["A", "B", "C"], ["D", "E"]);
    expect([403, 404]).toContain(await writeStatus("E", taskId, cols.done));
    expect(await taskCount(title)).toBe(1);
  });

  it("ten hops N0→…→N10: leaf and middle writes are read by all eleven orgs; a middle revocation cuts N4…N10", async () => {
    const edges = CHAIN10.slice(0, -1).map((k, i) => [k, CHAIN10[i + 1]] as [string, string]);
    const { taskId, title, edgeOf, cols } = await build("N0", edges);
    const t0 = Date.now();
    expect(await writeStatus("N10", taskId, cols.done)).toBe(200);
    await expectStatusEverywhere(taskId, cols.done, CHAIN10, ["Y"]);
    const elapsed = Date.now() - t0;
    expect(elapsed, `write + 12 reads at depth 10 took ${elapsed}ms`).toBeLessThan(15_000);
    expect(await writeStatus("N5", taskId, cols.doing)).toBe(200);
    await expectStatusEverywhere(taskId, cols.doing, CHAIN10, []);
    await expectNeighbours(taskId, "N0", edges, CHAIN10);
    const { db: store } = await import("@/data/store");
    expect((await revokeTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: edgeOf.N4, actorUserId: orgs.N0.adminUserId })).ok).toBe(true);
    await expectStatusEverywhere(taskId, cols.doing, CHAIN10.slice(0, 4), CHAIN10.slice(4));
    expect(await taskCount(title)).toBe(1);
  });
});

describe("parallel collaborators", () => {
  for (const n of [3, 5]) {
    it(`A→{${PARALLEL.slice(0, n).join(",")}}: one status for all; each sees only A; revoking P2 leaves the rest`, async () => {
      const ps = PARALLEL.slice(0, n);
      const edges = ps.map((p) => ["A", p] as [string, string]);
      const { taskId, title, edgeOf, cols } = await build("A", edges);
      expect(await writeStatus("P2", taskId, cols.doing)).toBe(200);
      await expectStatusEverywhere(taskId, cols.doing, ["A", ...ps], ["Y"]);
      await expectNeighbours(taskId, "A", edges, ["A", ...ps]);
      const { db: store } = await import("@/data/store");
      expect((await revokeTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: edgeOf.P2, actorUserId: orgs.A.adminUserId })).ok).toBe(true);
      const rest = ps.filter((p) => p !== "P2");
      expect(await writeStatus(rest[rest.length - 1], taskId, cols.done)).toBe(200);
      await expectStatusEverywhere(taskId, cols.done, ["A", ...rest], ["P2"]);
      expect(await taskCount(title)).toBe(1);
    });
  }
});

describe("nested and parallel: A→{B,C}, B→{D,E}, C→F", () => {
  const edges: Array<[string, string]> = [["A", "B"], ["A", "C"], ["B", "D"], ["B", "E"], ["C", "F"]];
  const all = ["A", "B", "C", "D", "E", "F"];

  it("writes from the root, an intermediate org and leaves are read by every participant; neighbours only", async () => {
    const { taskId, title, cols } = await build("A", edges);
    for (const [writer, col] of [["A", cols.doing], ["B", cols.done], ["F", cols.todo], ["D", cols.doing]] as const) {
      expect(await writeStatus(writer, taskId, col)).toBe(200);
      await expectStatusEverywhere(taskId, col, all, ["Y"]);
    }
    await expectNeighbours(taskId, "A", edges, all);
    // Sibling branches stay apart: F's view never mentions B, D or E; D's never mentions C or F.
    const f = await readStatus("F", taskId);
    for (const k of ["A", "B", "D", "E"]) expect(f.text).not.toContain(orgs[k].orgId);
    const d = await readStatus("D", taskId);
    for (const k of ["A", "C", "E", "F"]) expect(d.text).not.toContain(orgs[k].orgId);
    expect(await taskCount(title)).toBe(1);
  });

  it("revoking A→B removes B, D, E; C and F keep working; revoking C→F then removes only F", async () => {
    const { taskId, title, edgeOf, cols } = await build("A", edges);
    const { db: store } = await import("@/data/store");
    expect((await revokeTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: edgeOf.B, actorUserId: orgs.A.adminUserId })).ok).toBe(true);
    expect(await writeStatus("F", taskId, cols.done)).toBe(200);
    await expectStatusEverywhere(taskId, cols.done, ["A", "C", "F"], ["B", "D", "E"]);
    for (const gone of ["B", "D", "E"]) expect([403, 404]).toContain(await writeStatus(gone, taskId, cols.todo));
    await expectNeighbours(taskId, "A", edges.filter(([, to]) => !["B", "D", "E"].includes(to)), ["A", "C", "F"]);
    expect((await revokeTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: edgeOf.F, actorUserId: orgs.C.adminUserId })).ok).toBe(true);
    await expectStatusEverywhere(taskId, cols.done, ["A", "C"], ["F"]);
    expect(await taskCount(title)).toBe(1);
  });
});

describe("concurrency", () => {
  it("duplicate delegation requests to the same org, concurrently: exactly one edge (20 rounds)", async () => {
    const b = await boardFor("A");
    for (let i = 0; i < 20; i++) {
      const taskId = await b.newTask(`Dup ${crypto.randomUUID().slice(0, 8)}`);
      const c1 = db.scopedConnection();
      const c2 = db.scopedConnection();
      try {
        const [r1, r2] = await Promise.all([
          createTaskDelegation(c1.db as unknown as LifecycleDb, { taskId, actorUserId: orgs.A.adminUserId, targetOrgId: orgs.Z.orgId }),
          createTaskDelegation(c2.db as unknown as LifecycleDb, { taskId, actorUserId: orgs.A.adminUserId, targetOrgId: orgs.Z.orgId }),
        ]);
        expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
        const failed = r1.ok ? r2 : r1;
        expect(failed.ok ? null : failed.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
      } finally {
        await c1.end();
        await c2.end();
      }
      expect((await db.raw`select count(*)::int n from task_delegations where task_id = ${taskId} and delegated_to_org_id = ${orgs.Z.orgId}`)[0].n).toBe(1);
    }
  }, 120_000);

  it("sibling accept and sibling revoke, concurrently: both apply, independently (20 rounds)", async () => {
    const b = await boardFor("A");
    const { db: store } = await import("@/data/store");
    for (let i = 0; i < 20; i++) {
      const taskId = await b.newTask(`Siblings ${crypto.randomUUID().slice(0, 8)}`);
      const s1 = await createTaskDelegation(store as unknown as LifecycleDb, { taskId, actorUserId: orgs.A.adminUserId, targetOrgId: orgs.S1.orgId });
      const s2 = await createTaskDelegation(store as unknown as LifecycleDb, { taskId, actorUserId: orgs.A.adminUserId, targetOrgId: orgs.S2.orgId });
      if (!s1.ok || !s2.ok) throw new Error("setup");
      await acceptTaskDelegation(store as unknown as LifecycleDb, { taskId, delegationId: s2.data.id, actorUserId: orgs.S2.adminUserId });
      const c1 = db.scopedConnection();
      const c2 = db.scopedConnection();
      try {
        const [accepted, revoked] = await Promise.all([
          acceptTaskDelegation(c1.db as unknown as LifecycleDb, { taskId, delegationId: s1.data.id, actorUserId: orgs.S1.adminUserId }),
          revokeTaskDelegation(c2.db as unknown as LifecycleDb, { taskId, delegationId: s2.data.id, actorUserId: orgs.A.adminUserId }),
        ]);
        expect(accepted.ok).toBe(true);
        expect(revoked.ok).toBe(true);
      } finally {
        await c1.end();
        await c2.end();
      }
      const rows = await db.raw`select delegated_to_org_id, status from task_delegations where task_id = ${taskId}`;
      const statusOf = (k: string) => rows.find((r) => r.delegated_to_org_id === orgs[k].orgId)?.status;
      expect(statusOf("S1")).toBe("active");
      expect(statusOf("S2")).toBe("revoked");
    }
  }, 120_000);

  it("root revocation racing a depth-5 child's acceptance and a depth-6 child's creation: nothing stays live below a revoked edge (20 rounds each)", async () => {
    const chain: Array<[string, string]> = [["A", "R1"], ["R1", "R2"], ["R2", "R3"], ["R3", "R4"]];
    const { db: store } = await import("@/data/store");
    let liveBelowRevoked = 0;
    for (let i = 0; i < 20; i++) {
      // Acceptance at depth 5 (R4→R5 pending) vs revoking R1→R2.
      const { taskId, edgeOf } = await build("A", chain);
      const pending = await createTaskDelegation(store as unknown as LifecycleDb, { taskId, actorUserId: orgs.R4.adminUserId, targetOrgId: orgs.R5.orgId, parentDelegationId: edgeOf.R4 });
      if (!pending.ok) throw new Error("setup");
      const c1 = db.scopedConnection();
      const c2 = db.scopedConnection();
      try {
        await Promise.all([
          acceptTaskDelegation(c1.db as unknown as LifecycleDb, { taskId, delegationId: pending.data.id, actorUserId: orgs.R5.adminUserId }),
          revokeTaskDelegation(c2.db as unknown as LifecycleDb, { taskId, delegationId: edgeOf.R2, actorUserId: orgs.A.adminUserId }),
        ]);
      } finally {
        await c1.end();
        await c2.end();
      }
      // Creation at depth 6 (R5→R6 by R5, under an accepted R4→R5) vs revoking R2→R3.
      const t2 = await build("A", [...chain, ["R4", "R5"]]);
      const c3 = db.scopedConnection();
      const c4 = db.scopedConnection();
      try {
        await Promise.all([
          createTaskDelegation(c3.db as unknown as LifecycleDb, { taskId: t2.taskId, actorUserId: orgs.R5.adminUserId, targetOrgId: orgs.R6.orgId, parentDelegationId: t2.edgeOf.R5 }),
          revokeTaskDelegation(c4.db as unknown as LifecycleDb, { taskId: t2.taskId, delegationId: t2.edgeOf.R3, actorUserId: orgs.A.adminUserId }),
        ]);
      } finally {
        await c3.end();
        await c4.end();
      }
      for (const t of [taskId, t2.taskId]) {
        const [{ n }] = await db.raw`
          with recursive below(id) as (
            select id from task_delegations where task_id = ${t} and status = 'revoked'
            union
            select c.id from task_delegations c join below b on c.parent_delegation_id = b.id
          )
          select count(*)::int n from task_delegations d join below b on b.id = d.id where d.status in ('active', 'pending')`;
        liveBelowRevoked += n;
      }
      // And nobody below the revoked edge can read the task.
      for (const org of ["R5", "R6"]) expect((await readStatus(org, t2.taskId)).status).toBe(404);
    }
    expect(liveBelowRevoked).toBe(0);
  }, 240_000);
});
