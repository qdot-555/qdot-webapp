import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptTaskDelegation,
  createTaskDelegation,
  revokeTaskDelegation,
  type LifecycleDb,
} from "@/lib/tasks/delegation-service";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// S5-C on real PostgreSQL. Revoking a delegation ends the current assignments made
// under it (and under its descendants), records that in the assignment history, and
// leaves unrelated branches alone. Rows left behind by any other path still grant
// nothing: lists, escalation and comment notifications check live access.
// Assignment changes and revocations serialize on the task's delegation lock.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
  sent: [] as Array<Record<string, any>>,
  gate: null as null | { reached: () => void; open: Promise<void> },
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({
  createNotification: async (n: Record<string, any>) => { h.sent.push(n); },
  createNotifications: async (ns: Array<Record<string, any>>) => { h.sent.push(...ns); },
}));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));
vi.mock("@/lib/email", () => ({ sendEscalationEmail: async () => {}, sendInvitationEmail: async () => {} }));
// Pause an assignment write inside the PATCH transaction when a gate is armed.
vi.mock("@/lib/tasks/task-access", async (orig) => {
  const real = await orig<typeof import("@/lib/tasks/task-access")>();
  return {
    ...real,
    syncAssigneesForRelationship: async (...args: Parameters<typeof real.syncAssigneesForRelationship>) => {
      const g = h.gate;
      if (g) { h.gate = null; g.reached(); await g.open; }
      return real.syncAssigneesForRelationship(...args);
    },
  };
});

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};

async function addUser(label: string, orgKey: string, role: string) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[orgKey].orgId}, ${id}, ${role}, 'active', ${W[orgKey]})`;
  U[label] = id;
}
function as(label: string, orgKey: string, role: string) {
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: orgKey, slug: null, role, orgId: orgs[orgKey].orgId } };
}
const exec = () => db.connection() as unknown as LifecycleDb;

/** A→B→C and A→X, all live; one assignee each; returns ids. */
async function fixtureTask(title = "Revocation fixture task") {
  const taskId = await board.newTask(title);
  const ins = async (by: string, to: string, parent: string | null = null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  const AB = await ins("A", "B");
  const BC = await ins("B", "C", AB);
  const AX = await ins("A", "X");
  for (const [u, d, o] of [[U.staffA, null, "A"], [U.staffB, AB, "B"], [U.staffC, BC, "C"], [U.staffX, AX, "X"]] as const) {
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${u}, ${d}, ${orgs[o].orgId})`;
  }
  await db.raw`insert into task_delegation_history (task_id, from_assignee_user_ids, to_assignee_user_ids, delegated_by_user_id, reason)
    values (${taskId}, ${[]}::uuid[], ${[U.staffB]}::uuid[], ${U.adminB}, 'B assigns')`;
  return { taskId, AB, BC, AX };
}
const assigneesOf = async (taskId: string) =>
  (await db.raw`select user_id from task_assignees where task_id = ${taskId}`).map((r) => r.user_id as string).sort();
const req = (body?: unknown, url = "http://x/api") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const settledWithin = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.then(() => true, () => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "X"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "X"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  for (const k of ["B", "C", "X"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${k}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C", "X"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  for (const [l, o] of [["staffA", "A"], ["staffB", "B"], ["staffB2", "B"], ["staffC", "C"], ["staffX", "X"]] as const) await addUser(l, o, "member");
});
afterAll(() => db.end());
beforeEach(() => { h.sent.length = 0; h.gate = null; });

describe("revocation ends current assignments under the revoked subtree", () => {
  it("revoking A→B removes B's and C's (descendant) rows, keeps A's and the unrelated X branch", async () => {
    const { taskId, AB } = await fixtureTask();
    expect((await revokeTaskDelegation(exec(), { taskId, delegationId: AB, actorUserId: U.adminA })).ok).toBe(true);
    expect(await assigneesOf(taskId)).toEqual([U.staffA, U.staffX].sort());
    const [x] = await db.raw`select status from task_delegations where task_id = ${taskId} and delegated_to_org_id = ${orgs.X.orgId}`;
    expect(x.status).toBe("active");
  });

  it("revoking only B→C removes C's rows and keeps B's", async () => {
    const { taskId, BC } = await fixtureTask();
    expect((await revokeTaskDelegation(exec(), { taskId, delegationId: BC, actorUserId: U.adminB })).ok).toBe(true);
    expect(await assigneesOf(taskId)).toEqual([U.staffA, U.staffB, U.staffX].sort());
  });

  it("history keeps the earlier entries and records the removal", async () => {
    const { taskId, AB } = await fixtureTask();
    await revokeTaskDelegation(exec(), { taskId, delegationId: AB, actorUserId: U.adminA });
    const rows = await db.raw`select reason, from_assignee_user_ids f, to_assignee_user_ids t from task_delegation_history where task_id = ${taskId} order by created_at`;
    expect(rows[0].reason).toBe("B assigns");
    const removal = rows.find((r) => /revoked/i.test(String(r.reason)));
    expect(removal).toBeTruthy();
    expect([...removal!.f].sort()).toEqual([U.staffB, U.staffC].sort());
    expect([...removal!.t]).toEqual([]);
  });

  it("re-delegating after revocation starts clean: the new edge's admin can assign again", async () => {
    const { taskId, AB } = await fixtureTask();
    await revokeTaskDelegation(exec(), { taskId, delegationId: AB, actorUserId: U.adminA });
    const created = await createTaskDelegation(exec(), { taskId, actorUserId: U.adminA, targetOrgId: orgs.B.orgId });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await acceptTaskDelegation(exec(), { taskId, delegationId: created.data.id, actorUserId: U.adminB })).ok).toBe(true);
    as("adminB", "B", "admin");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    expect(((await PATCH(req({ assigneeUserIds: [U.staffB2] }), { params: Promise.resolve({ taskId }) })) as Response).status).toBe(200);
    const [row] = await db.raw`select delegation_id from task_assignees where task_id = ${taskId} and user_id = ${U.staffB2}`;
    expect(row.delegation_id).toBe(created.data.id);
  });
});

describe("rows left behind grant nothing (defense in depth)", () => {
  /** Revoke without the service (as another path might), leaving B's row in place. */
  async function staleTask() {
    const { taskId, AB } = await fixtureTask("Stale secret task");
    await db.raw`update task_delegations set status = 'revoked', revoked_at = now() where task_id = ${taskId} and delegated_to_org_id in (${orgs.B.orgId}, ${orgs.C.orgId})`;
    expect(await assigneesOf(taskId)).toContain(U.staffB);
    return { taskId, AB };
  }

  it("the organization task list does not show the task to the stale assignee", async () => {
    const { taskId } = await staleTask();
    as("staffB", "B", "member");
    // Only owners/admins (or legacy collaborators) can call the org task list; check as B's admin with a stale row too.
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.adminB}, null, ${orgs.B.orgId})`;
    as("adminB", "B", "admin");
    const { GET } = await import("@/app/api/organizations/[orgId]/tasks/route");
    const res = (await GET(req(), { params: Promise.resolve({ orgId: orgs.B.orgId }) })) as Response;
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain(taskId);
    expect(text).not.toContain("Stale secret task");
  });

  it("escalation is closed to the stale assignee, and shows no title", async () => {
    const { taskId } = await staleTask();
    as("staffB", "B", "member");
    const { GET } = await import("@/app/api/tasks/[taskId]/escalate/route");
    const res = (await GET(req(undefined, `http://x/api/tasks/${taskId}/escalate`), { params: Promise.resolve({ taskId }) })) as Response;
    const text = await res.text();
    expect([403, 404]).toContain(res.status);
    expect(text).not.toContain("Stale secret task");
  });

  it("a comment notifies current assignees only — not the stale one", async () => {
    const { taskId } = await staleTask();
    as("adminA", "A", "admin");
    const { POST } = await import("@/app/api/tasks/[taskId]/conversation/messages/route");
    const res = (await POST(req({ body: "Status update for everyone" }), { params: Promise.resolve({ taskId }) })) as Response;
    expect(res.status).toBeLessThan(300);
    const recipients = h.sent.map((n) => n.recipientUserId);
    expect(recipients).not.toContain(U.staffB);
    expect(recipients).not.toContain(U.staffC);
  });
});

describe("recurring instances copy only the owner org's own assignees", () => {
  it("loadOwnerScopedAssigneeUserIds ignores delegate rows", async () => {
    const { taskId } = await fixtureTask();
    const { loadOwnerScopedAssigneeUserIds } = await import("@/lib/tasks/assignees");
    expect(await loadOwnerScopedAssigneeUserIds(db.connection(), taskId, orgs.A.orgId)).toEqual([U.staffA]);
  });
});

describe("assignment changes race revocation (real PostgreSQL)", () => {
  async function patchAssign(taskId: string, ids: string[]) {
    as("adminB", "B", "admin");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    return ((await PATCH(req({ assigneeUserIds: ids }), { params: Promise.resolve({ taskId }) })) as Response).status;
  }
  const arm = () => {
    let release!: () => void; let reached!: () => void;
    const open = new Promise<void>((r) => (release = r));
    const atGate = new Promise<void>((r) => (reached = r));
    h.gate = { reached, open };
    return { release, atGate };
  };

  it("assignment paused inside its transaction: revoke waits, then removes the new row too", async () => {
    const { taskId, AB } = await fixtureTask();
    const g = arm();
    const patching = patchAssign(taskId, [U.staffB, U.staffB2]);
    await g.atGate;
    const revoking = revokeTaskDelegation(exec(), { taskId, delegationId: AB, actorUserId: U.adminA });
    expect(await settledWithin(revoking, 500)).toBe(false); // blocked by the task lock
    g.release();
    expect(await patching).toBe(200);
    expect((await revoking).ok).toBe(true);
    const rows = await assigneesOf(taskId);
    expect(rows).not.toContain(U.staffB2);
    expect(rows).not.toContain(U.staffB);
  });

  it("revoke first: the assignment waits for it, then is refused and writes nothing", async () => {
    const { taskId, AB } = await fixtureTask();
    // Hold the task lock in an open transaction that revokes, then commit.
    const c = db.scopedConnection();
    let commit!: () => void;
    let locked!: () => void;
    const held = new Promise<void>((r) => (commit = r));
    const lockTaken = new Promise<void>((r) => (locked = r));
    const revoking = (c.db as unknown as LifecycleDb).transaction(async (tx) => {
      await tx.execute((await import("drizzle-orm")).sql`select pg_advisory_xact_lock(hashtextextended(${taskId}::text, 0))`);
      locked();
      await held;
      return null;
    });
    // Start the assignment only once the lock is really held (otherwise, under load, the
    // assignment can take the lock first and the test no longer exercises "revoke first").
    await lockTaken;
    const patching = patchAssign(taskId, [U.staffB, U.staffB2]);
    expect(await settledWithin(patching, 500)).toBe(false);   // assignment waits on the lock
    await db.raw`update task_delegations set status = 'revoked', revoked_at = now() where id = ${AB}`;
    commit();
    await revoking;
    await c.end();
    expect([403, 404, 409]).toContain(await patching);
    expect(await assigneesOf(taskId)).not.toContain(U.staffB2);
  });

  it("stress: 60 unforced assignment+revoke pairs never leave a row under a revoked edge", async () => {
    let stale = 0;
    for (let i = 0; i < 60; i++) {
      const { taskId, AB } = await fixtureTask();
      const c = db.scopedConnection();
      try {
        await Promise.all([
          patchAssign(taskId, [U.staffB, U.staffB2]),
          revokeTaskDelegation(c.db as unknown as LifecycleDb, { taskId, delegationId: AB, actorUserId: U.adminA }),
        ]);
      } finally {
        await c.end();
      }
      const [{ n }] = await db.raw`select count(*)::int n from task_assignees ta join task_delegations d on d.id = ta.delegation_id
        where ta.task_id = ${taskId} and d.status <> 'active'`;
      stale += n;
    }
    expect(stale).toBe(0);
  }, 180_000);
});
