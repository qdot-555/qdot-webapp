import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";
import { revokeTaskDelegation, type LifecycleDb } from "@/lib/tasks/delegation-service";

// Status write vs revocation, on real PostgreSQL, deterministic interleavings.
// A status change (PATCH columnId or board move) by a collaborator must not commit after a
// revocation of its delegation (or of an ancestor edge) has committed:
// - revoke first: the write waits for the task's delegation lock, re-checks the relationship
//   under it, and is refused without writing;
// - write first: the revocation waits until the authorized write has committed.
// Tree: A→B→C.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  calls: 0,
  pauseOnCall: 0,
  gate: null as null | { reached: () => void; wait: Promise<void> },
}));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));
// A pause point: the Nth relationship lookup of a request (the re-check inside the write transaction).
vi.mock("@/lib/tasks/task-access", async (orig) => {
  const real = await orig<typeof import("@/lib/tasks/task-access")>();
  return {
    ...real,
    getTaskRelationshipContext: async (...args: Parameters<typeof real.getTaskRelationshipContext>) => {
      h.calls += 1;
      if (h.gate && h.calls === h.pauseOnCall) {
        const g = h.gate;
        h.gate = null;
        g.reached();
        await g.wait;
      }
      return real.getTaskRelationshipContext(...args);
    },
  };
});

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const COL: Record<string, string> = {};

const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
const as = (userId: string) => { h.user = { id: userId, email: "x@example.test" }; h.calls = 0; };
const settledWithin = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.then(() => true, () => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);

async function tree() {
  const taskId = await board.newTask(`Race task ${crypto.randomUUID().slice(0, 8)}`);
  const ins = async (by: string, to: string, parent: string | null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${orgs.A.adminUserId}, 'active') returning id`)[0].id as string;
  const AB = await ins("A", "B", null);
  const BC = await ins("B", "C", AB);
  return { taskId, AB, BC };
}
const columnOf = async (taskId: string) => (await db.raw`select column_id from tasks where id = ${taskId}`)[0].column_id as string;

async function patchStatus(userId: string, taskId: string, columnId: string) {
  as(userId);
  const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
  return ((await PATCH(req({ columnId }), { params: Promise.resolve({ taskId }) })) as Response).status;
}
async function moveStatus(userId: string, taskId: string, toColumnId: string) {
  as(userId);
  const { POST } = await import("@/app/api/tasks/move/route");
  return ((await POST(req({ boardId: board.boardId, taskId, toColumnId, newIndex: 0 }))) as Response).status;
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C"]);
  for (const [s, t] of [["A", "B"], ["B", "C"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  COL.todo = board.columnId;
  COL.done = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'Done', 1, 'done') returning id`)[0].id;
});
afterAll(() => db.end());

/** Holds the task's delegation lock in an open transaction that revokes `edgeId`; resolves `commit` to finish. */
function heldRevocation(taskId: string, edgeId: string) {
  const c = db.scopedConnection();
  let commit!: () => void;
  let locked!: () => void;
  const held = new Promise<void>((r) => (commit = r));
  const lockTaken = new Promise<void>((r) => (locked = r));
  const done = (c.db as unknown as LifecycleDb).transaction(async (tx) => {
    const { sql } = await import("drizzle-orm");
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${taskId}::text, 0))`);
    await tx.execute(sql`update task_delegations set status = 'revoked', revoked_at = now() where id = ${edgeId}`);
    locked();
    await held;
    return null;
  }).finally(() => c.end());
  return { lockTaken, commit, done };
}

// The re-check under the locks is the 2nd relationship lookup of a PATCH and the 3rd of a
// board move (the move route first runs the general access check and its own field check).
for (const [label, write, lockedCall] of [["PATCH", patchStatus, 2], ["board move", moveStatus, 3]] as const) {
  describe(`${label} vs revocation`, () => {
    it("revoke first (own edge): the status write waits, then is refused and writes nothing", async () => {
      const { taskId, AB } = await tree();
      const r = heldRevocation(taskId, AB);
      await r.lockTaken;
      const writing = write(orgs.B.adminUserId, taskId, COL.done);
      expect(await settledWithin(writing, 500)).toBe(false); // waits on the delegation lock
      r.commit();
      await r.done;
      expect([403, 404, 409]).toContain(await writing);
      expect(await columnOf(taskId)).toBe(COL.todo);
    });

    it("revoke first (an ancestor edge): a downstream collaborator's write is refused too", async () => {
      const { taskId, AB } = await tree();
      const r = heldRevocation(taskId, AB);
      await r.lockTaken;
      const writing = write(orgs.C.adminUserId, taskId, COL.done);
      expect(await settledWithin(writing, 500)).toBe(false);
      r.commit();
      await r.done;
      expect([403, 404, 409]).toContain(await writing);
      expect(await columnOf(taskId)).toBe(COL.todo);
    });

    it("write first: the revocation waits until the authorized write has committed", async () => {
      const { taskId, AB } = await tree();
      let reached!: () => void;
      let release!: () => void;
      const atGate = new Promise<void>((r) => (reached = r));
      h.pauseOnCall = lockedCall; // the re-check under the locks, inside the write transaction
      h.gate = { reached, wait: new Promise<void>((r) => (release = r)) };
      const writing = write(orgs.B.adminUserId, taskId, COL.done);
      expect(await Promise.race([atGate.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 3000))])).toBe(true);
      const c = db.scopedConnection();
      const revoking = revokeTaskDelegation(c.db as unknown as LifecycleDb, { taskId, delegationId: AB, actorUserId: orgs.A.adminUserId });
      expect(await settledWithin(revoking, 500)).toBe(false); // blocked by the write's lock
      release();
      expect(await writing).toBe(200);
      expect((await revoking).ok).toBe(true);
      await c.end();
      expect(await columnOf(taskId)).toBe(COL.done);
      const [edge] = await db.raw`select status from task_delegations where id = ${AB}`;
      expect(edge.status).toBe("revoked");
      h.pauseOnCall = 0;
    });
  });
}
