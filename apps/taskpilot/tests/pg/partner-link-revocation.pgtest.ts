import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";
import {
  acceptTaskDelegation,
  createTaskDelegation,
  revokePartnerLink,
  type LifecycleDb,
} from "@/lib/tasks/delegation-service";

// Partner-link revocation on real PostgreSQL. Revoking (or rejecting) the A–B link revokes, in
// one transaction, every pending/active delegation between A and B in either direction and the
// subtrees under them; unrelated branches, paths through a third org, task rows, delegation rows
// (kept as revoked) and memberships are untouched. Concurrent creation, acceptance and deep
// creation never leave a live edge behind a revoked link.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));

const db = openTestDb();
const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;

type Orgs = Awaited<ReturnType<typeof seedOrgs>>;
const linkId = async (s: string, t: string) =>
  (await db.raw`select id from org_delegation_links where source_org_id = ${s} and target_org_id = ${t}`)[0].id as string;
const status = async (id: string) => (await db.raw`select status from task_delegations where id = ${id}`)[0].status as string;
const edge = async (taskId: string, by: string, to: string, parent: string | null, actor: string, st = "active") =>
  (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${parent}, ${by}, ${to}, ${actor}, ${st}) returning id`)[0].id as string;
const liveBetween = async (a: string, b: string) =>
  (await db.raw`select count(*)::int as n from task_delegations
    where status in ('pending','active') and ((delegated_by_org_id = ${a} and delegated_to_org_id = ${b}) or (delegated_by_org_id = ${b} and delegated_to_org_id = ${a}))`)[0].n as number;

describe("revoking the A–B link through the route", () => {
  let o: Orgs;
  const T: Record<string, string> = {};
  const E: Record<string, string> = {};
  let staffB = "";

  beforeAll(async () => {
    o = await seedOrgs(db.raw, ["A", "B", "C", "D", "Z", "Y"]);
    for (const [s, t] of [["A", "B"], ["B", "D"], ["A", "C"], ["C", "B"], ["Z", "B"], ["B", "Y"]]) await approveLink(db.raw, o[s].orgId, o[t].orgId);
    const boardA = await seedBoard(db.raw, o.A.orgId);
    const boardB = await seedBoard(db.raw, o.B.orgId);
    const boardZ = await seedBoard(db.raw, o.Z.orgId);
    T.a1 = await boardA.newTask("A1");
    T.a2 = await boardA.newTask("A2");
    T.b1 = await boardB.newTask("B1");
    T.z1 = await boardZ.newTask("Z1");
    E.AB = await edge(T.a1, o.A.orgId, o.B.orgId, null, o.A.adminUserId);
    E.BD = await edge(T.a1, o.B.orgId, o.D.orgId, E.AB, o.B.adminUserId);
    E.AC = await edge(T.a1, o.A.orgId, o.C.orgId, null, o.A.adminUserId);
    E.ABpending = await edge(T.a2, o.A.orgId, o.B.orgId, null, o.A.adminUserId, "pending");
    E.AC2 = await edge(T.a2, o.A.orgId, o.C.orgId, null, o.A.adminUserId);
    E.CB2 = await edge(T.a2, o.C.orgId, o.Y.orgId, E.AC2, o.C.adminUserId); // a third-org path stays
    E.BA = await edge(T.b1, o.B.orgId, o.A.orgId, null, o.B.adminUserId);   // reverse direction
    E.ZB = await edge(T.z1, o.Z.orgId, o.B.orgId, null, o.Z.adminUserId);   // unrelated pair
    E.BY = await edge(T.z1, o.B.orgId, o.Y.orgId, E.ZB, o.B.adminUserId);
    staffB = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email) values (${staffB}, ${`sb-${staffB.slice(0, 6)}@example.test`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${o.B.orgId}, ${staffB}, 'member', 'active')`;
    await db.raw`insert into task_assignees (task_id, user_id, source_org_id, delegation_id) values (${T.a1}, ${staffB}, ${o.B.orgId}, ${E.AB})`;
  });

  it("revokes A–B edges both ways with their subtrees; keeps everything else", async () => {
    h.user = { id: o.B.adminUserId, email: "b@example.test" };
    const { PATCH } = await import("@/app/api/organizations/[orgId]/delegation-links/[linkId]/route");
    const id = await linkId(o.A.orgId, o.B.orgId);
    const res = (await PATCH(req({ status: "revoked" }), { params: Promise.resolve({ orgId: o.B.orgId, linkId: id }) })) as Response;
    expect(res.status).toBe(200);
    expect((await db.raw`select status from org_delegation_links where id = ${id}`)[0].status).toBe("revoked");
    for (const k of ["AB", "BD", "ABpending", "BA"]) expect(await status(E[k]), k).toBe("revoked");
    for (const k of ["AC", "AC2", "CB2", "ZB", "BY"]) expect(await status(E[k]), k).toBe("active");
    // Records kept: tasks, delegation rows; membership untouched; assignment under the revoked edge ended.
    expect((await db.raw`select count(*)::int as n from tasks where id in (${T.a1}, ${T.a2}, ${T.b1})`)[0].n).toBe(3);
    expect((await db.raw`select count(*)::int as n from memberships where user_id = ${staffB}`)[0].n).toBe(1);
    expect((await db.raw`select count(*)::int as n from task_assignees where task_id = ${T.a1} and user_id = ${staffB}`)[0].n).toBe(0);
  });

  it("B's people lose the task at once; C's branch keeps it", async () => {
    const { getTaskRelationshipContext } = await import("@/lib/tasks/task-access");
    const { db: appDb } = await import("@/data/store");
    expect((await getTaskRelationshipContext(appDb, T.a1, o.B.adminUserId))?.canViewTask).toBe(false);
    expect((await getTaskRelationshipContext(appDb, T.a1, o.D.adminUserId))?.canViewTask).toBe(false);
    expect((await getTaskRelationshipContext(appDb, T.a1, o.C.adminUserId))?.canViewTask).toBe(true);
  });

  it("a new delegation between them is refused once the link is revoked", async () => {
    const { db: appDb } = await import("@/data/store");
    const r = await createTaskDelegation(appDb as unknown as LifecycleDb, { taskId: T.a2, actorUserId: o.A.adminUserId, targetOrgId: o.B.orgId });
    expect(r.ok).toBe(false);
  });
});

describe("an independent approved link keeps the delegations", () => {
  it("revoking A→B while B→A is still approved revokes no delegation", async () => {
    const o = await seedOrgs(db.raw, ["A", "B"]);
    await approveLink(db.raw, o.A.orgId, o.B.orgId);
    await approveLink(db.raw, o.B.orgId, o.A.orgId);
    const board = await seedBoard(db.raw, o.A.orgId);
    const t = await board.newTask("kept");
    const ab = await edge(t, o.A.orgId, o.B.orgId, null, o.A.adminUserId);
    const { db: appDb } = await import("@/data/store");
    const r = await revokePartnerLink(appDb as unknown as LifecycleDb, { linkId: await linkId(o.A.orgId, o.B.orgId), actorUserId: o.A.adminUserId });
    expect(r.ok && r.revokedDelegationIds).toEqual([]);
    expect(await status(ab)).toBe("active");
  });
});

describe("races: revocation never leaves a live edge behind", () => {
  const ROUNDS = 20;

  async function round(kind: "create" | "accept" | "deep") {
    const o = await seedOrgs(db.raw, ["A", "B", "D"]);
    await approveLink(db.raw, o.A.orgId, o.B.orgId);
    await approveLink(db.raw, o.B.orgId, o.D.orgId);
    const board = await seedBoard(db.raw, o.A.orgId);
    const t = await board.newTask(`race ${kind} ${crypto.randomUUID().slice(0, 6)}`);
    let pending = "";
    let parent = "";
    if (kind === "accept") pending = await edge(t, o.A.orgId, o.B.orgId, null, o.A.adminUserId, "pending");
    if (kind === "deep") parent = await edge(t, o.A.orgId, o.B.orgId, null, o.A.adminUserId);
    const c1 = db.scopedConnection();
    const c2 = db.scopedConnection();
    const lid = await linkId(o.A.orgId, o.B.orgId);
    const other =
      kind === "create"
        ? createTaskDelegation(c1.db as unknown as LifecycleDb, { taskId: t, actorUserId: o.A.adminUserId, targetOrgId: o.B.orgId })
        : kind === "accept"
          ? acceptTaskDelegation(c1.db as unknown as LifecycleDb, { taskId: t, delegationId: pending, actorUserId: o.B.adminUserId })
          : createTaskDelegation(c1.db as unknown as LifecycleDb, { taskId: t, actorUserId: o.B.adminUserId, targetOrgId: o.D.orgId, parentDelegationId: parent });
    const revoking = revokePartnerLink(c2.db as unknown as LifecycleDb, { linkId: lid, actorUserId: o.B.adminUserId });
    const [, rv] = await Promise.all([other.catch(() => null), revoking]);
    await Promise.all([c1.end(), c2.end()]);
    expect(rv.ok).toBe(true);
    // Nothing live on the task through the revoked pair (and so nothing live below it).
    const live = await db.raw`select count(*)::int as n from task_delegations where task_id = ${t} and status in ('pending','active')`;
    expect(live[0].n, `${kind}`).toBe(0);
    expect(await liveBetween(o.A.orgId, o.B.orgId)).toBe(0);
  }

  it(`link revocation vs a new delegation between the pair (${ROUNDS} rounds)`, async () => {
    for (let i = 0; i < ROUNDS; i++) await round("create");
  }, 60_000);
  it(`link revocation vs accepting a pending delegation (${ROUNDS} rounds)`, async () => {
    for (let i = 0; i < ROUNDS; i++) await round("accept");
  }, 60_000);
  it(`link revocation vs a deeper delegation under the pair's edge (${ROUNDS} rounds)`, async () => {
    for (let i = 0; i < ROUNDS; i++) await round("deep");
  }, 60_000);
});

describe("deterministic: creation waits for an in-flight link revocation", () => {
  it("a delegation started while the revocation holds the pair lock is refused after it commits", async () => {
    const o = await seedOrgs(db.raw, ["A", "B"]);
    await approveLink(db.raw, o.A.orgId, o.B.orgId);
    const board = await seedBoard(db.raw, o.A.orgId);
    const t = await board.newTask("held");
    const lid = await linkId(o.A.orgId, o.B.orgId);
    const { lockOrgPair } = await import("@/lib/tasks/delegation-service");
    const { sql } = await import("drizzle-orm");
    const held = db.scopedConnection();
    let commit!: () => void;
    let locked!: () => void;
    const gate = new Promise<void>((r) => (commit = r));
    const lockTaken = new Promise<void>((r) => (locked = r));
    const revocation = (held.db as unknown as LifecycleDb).transaction(async (tx) => {
      await lockOrgPair(tx, o.A.orgId, o.B.orgId);
      await tx.execute(sql`update org_delegation_links set status = 'revoked' where id = ${lid}`);
      locked();
      await gate;
      return null;
    });
    await lockTaken;
    const c = db.scopedConnection();
    const creating = createTaskDelegation(c.db as unknown as LifecycleDb, { taskId: t, actorUserId: o.A.adminUserId, targetOrgId: o.B.orgId });
    const settled = await Promise.race([creating.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 500))]);
    expect(settled).toBe(false); // waits on the pair lock
    commit();
    await revocation;
    const r = await creating;
    await Promise.all([held.end(), c.end()]);
    expect(r.ok).toBe(false);
    expect(await liveBetween(o.A.orgId, o.B.orgId)).toBe(0);
  });
});

afterAll(() => db.end());
