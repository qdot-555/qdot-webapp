import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  acceptTaskDelegation,
  createTaskDelegation,
  revokeTaskDelegation,
  type LifecycleDb,
} from "@/lib/tasks/delegation-service";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Delegation lifecycle races on real PostgreSQL. Each transition holds the task's
// delegation lock for its whole transaction, so a competing transition on the same
// task waits, then sees the committed result:
// - a revoke can never be undone by an accept that started earlier;
// - a child can never stay live under a parent revoked at the same moment.

type Gate = { db: LifecycleDb; release: () => void; atGate: Promise<void> };

/** Pauses the first `kind` statement issued inside the executor's transaction until released. */
function gated(db: LifecycleDb, kind: "update" | "insert"): Gate {
  let release!: () => void;
  let reached!: () => void;
  const open = new Promise<void>((r) => (release = r));
  const atGate = new Promise<void>((r) => (reached = r));
  let armed = true;
  const wrapBuilder = (b: any): any =>
    new Proxy(b, {
      get(t, p) {
        if (p === "then") {
          return (res: any, rej: any) => {
            if (!armed) return t.then(res, rej);
            armed = false;
            reached();
            return open.then(() => t.then(res, rej));
          };
        }
        const v = t[p];
        return typeof v === "function"
          ? (...a: any[]) => { const r = v.apply(t, a); return r && typeof r === "object" && "then" in r ? wrapBuilder(r) : r; }
          : v;
      },
    });
  const wrapExec = (x: any): any =>
    new Proxy(x, {
      get(t, p) {
        if (p === kind) return (...a: any[]) => wrapBuilder(t[p](...a));
        if (p === "transaction") return (fn: any, cfg?: any) => t.transaction((tx: any) => fn(wrapExec(tx)), cfg);
        const v = t[p];
        return typeof v === "function" ? v.bind(t) : v;
      },
    });
  return { db: wrapExec(db), release, atGate };
}

const settledWithin = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.then(() => true, () => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);

describe("delegation lifecycle on real PostgreSQL", () => {
  const db = openTestDb();
  let orgs: Awaited<ReturnType<typeof seedOrgs>>;
  let newTask: () => Promise<string>;
  const exec = () => db.connection() as unknown as LifecycleDb;

  async function edge(taskId: string, by: string, to: string, status: string, parent: string | null = null) {
    const [d] = await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${by}, ${to}, ${orgs.A.adminUserId}, ${status}) returning id`;
    return d.id as string;
  }
  /** Two fresh connections for one concurrent pair; both closed afterwards. */
  async function pair<T>(fn: (x: LifecycleDb, y: LifecycleDb) => Promise<T>): Promise<T> {
    const a = db.scopedConnection();
    const b = db.scopedConnection();
    try {
      return await fn(a.db as unknown as LifecycleDb, b.db as unknown as LifecycleDb);
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
  }
  const row = async (id: string) => (await db.raw`select status, revoked_at from task_delegations where id = ${id}`)[0];
  const liveUnderRevoked = async (taskId: string) =>
    (await db.raw`select count(*)::int n from task_delegations c join task_delegations p on p.id = c.parent_delegation_id
      where c.task_id = ${taskId} and c.status in ('pending','active') and p.status = 'revoked'`)[0].n as number;

  beforeAll(async () => {
    orgs = await seedOrgs(db.raw, ["A", "B", "C", "D"]);
    for (const [s, t] of [["A", "B"], ["B", "C"], ["C", "D"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
    const board = await seedBoard(db.raw, orgs.A.orgId);
    newTask = () => board.newTask("lifecycle");
  });
  afterAll(() => db.end());

  describe("accept vs revoke", () => {
    it("accept paused inside its transaction: revoke waits for it, then revokes — final state revoked", async () => {
      const task = await newTask();
      const d = await edge(task, orgs.A.orgId, orgs.B.orgId, "pending");
      const g = gated(exec(), "update");
      const accepting = acceptTaskDelegation(g.db, { taskId: task, delegationId: d, actorUserId: orgs.B.adminUserId });
      await g.atGate;
      const revoking = revokeTaskDelegation(exec(), { taskId: task, delegationId: d, actorUserId: orgs.A.adminUserId });
      expect(await settledWithin(revoking, 500)).toBe(false); // blocked by the task lock
      g.release();
      expect((await accepting).ok).toBe(true);
      expect((await revoking).ok).toBe(true);
      const final = await row(d);
      expect(final.status).toBe("revoked");
      expect(final.revoked_at).not.toBeNull();
    });

    it("revoke paused inside its transaction: accept waits, then is refused — final state revoked", async () => {
      const task = await newTask();
      const d = await edge(task, orgs.A.orgId, orgs.B.orgId, "pending");
      const g = gated(exec(), "update");
      const revoking = revokeTaskDelegation(g.db, { taskId: task, delegationId: d, actorUserId: orgs.A.adminUserId });
      await g.atGate;
      const accepting = acceptTaskDelegation(exec(), { taskId: task, delegationId: d, actorUserId: orgs.B.adminUserId });
      expect(await settledWithin(accepting, 500)).toBe(false);
      g.release();
      expect((await revoking).ok).toBe(true);
      expect(await accepting).toMatchObject({ ok: false, code: "DELEGATION_ALREADY_REVOKED" });
      expect((await row(d)).status).toBe("revoked");
    });

    it("stress: 150 unforced accept+revoke pairs never end active", async () => {
      let activeAfterRevoke = 0;
      for (let i = 0; i < 150; i++) {
        const task = await newTask();
        const d = await edge(task, orgs.A.orgId, orgs.B.orgId, "pending");
        const [, r] = await pair((x, y) => Promise.all([
          acceptTaskDelegation(x, { taskId: task, delegationId: d, actorUserId: orgs.B.adminUserId }),
          revokeTaskDelegation(y, { taskId: task, delegationId: d, actorUserId: orgs.A.adminUserId }),
        ]));
        expect(r.ok).toBe(true);
        const f = await row(d);
        if (f.status !== "revoked" || f.revoked_at === null) activeAfterRevoke++;
      }
      expect(activeAfterRevoke).toBe(0);
    }, 180_000);
  });

  describe("child delegation vs parent revocation", () => {
    it("child insert paused inside its transaction: parent revoke waits, then revokes the new child too", async () => {
      const task = await newTask();
      const parent = await edge(task, orgs.A.orgId, orgs.B.orgId, "active");
      const g = gated(exec(), "insert");
      const creating = createTaskDelegation(g.db, { taskId: task, actorUserId: orgs.B.adminUserId, targetOrgId: orgs.C.orgId, parentDelegationId: parent });
      await g.atGate;
      const revoking = revokeTaskDelegation(exec(), { taskId: task, delegationId: parent, actorUserId: orgs.A.adminUserId });
      expect(await settledWithin(revoking, 500)).toBe(false);
      g.release();
      const created = await creating;
      expect(created.ok).toBe(true);
      const revoked = await revoking;
      expect(revoked.ok).toBe(true);
      if (!created.ok || !revoked.ok) return;
      expect(revoked.data.revokedDelegationIds.sort()).toEqual([parent, created.data.id].sort());
      expect((await row(created.data.id)).status).toBe("revoked");
      expect(await liveUnderRevoked(task)).toBe(0);
    });

    it("parent revoke paused inside its transaction: child creation waits, then is refused", async () => {
      const task = await newTask();
      const parent = await edge(task, orgs.A.orgId, orgs.B.orgId, "active");
      const g = gated(exec(), "update");
      const revoking = revokeTaskDelegation(g.db, { taskId: task, delegationId: parent, actorUserId: orgs.A.adminUserId });
      await g.atGate;
      const creating = createTaskDelegation(exec(), { taskId: task, actorUserId: orgs.B.adminUserId, targetOrgId: orgs.C.orgId, parentDelegationId: parent });
      expect(await settledWithin(creating, 500)).toBe(false);
      g.release();
      expect((await revoking).ok).toBe(true);
      expect(await creating).toMatchObject({ ok: false, code: "PARENT_NOT_ACTIVE" });
      const [{ n }] = await db.raw`select count(*)::int n from task_delegations where task_id = ${task} and parent_delegation_id = ${parent}`;
      expect(n).toBe(0);
    });

    it("stress: 150 unforced child-create + parent-revoke pairs leave no live child under a revoked parent", async () => {
      let orphans = 0;
      for (let i = 0; i < 150; i++) {
        const task = await newTask();
        const parent = await edge(task, orgs.A.orgId, orgs.B.orgId, "active");
        await pair((x, y) => Promise.all([
          createTaskDelegation(x, { taskId: task, actorUserId: orgs.B.adminUserId, targetOrgId: orgs.C.orgId, parentDelegationId: parent }),
          revokeTaskDelegation(y, { taskId: task, delegationId: parent, actorUserId: orgs.A.adminUserId }),
        ]));
        orphans += await liveUnderRevoked(task);
      }
      expect(orphans).toBe(0);
    }, 180_000);

    it("stress: grandchild create (C→D) vs root revoke (A→B), 100 pairs — nothing live below a revoked edge", async () => {
      let orphans = 0;
      for (let i = 0; i < 100; i++) {
        const task = await newTask();
        const ab = await edge(task, orgs.A.orgId, orgs.B.orgId, "active");
        const bc = await edge(task, orgs.B.orgId, orgs.C.orgId, "active", ab);
        await pair((x, y) => Promise.all([
          createTaskDelegation(x, { taskId: task, actorUserId: orgs.C.adminUserId, targetOrgId: orgs.D.orgId, parentDelegationId: bc }),
          revokeTaskDelegation(y, { taskId: task, delegationId: ab, actorUserId: orgs.A.adminUserId }),
        ]));
        orphans += await liveUnderRevoked(task);
      }
      expect(orphans).toBe(0);
    }, 180_000);

    it("stress: child accept (C accepts B→C) vs parent revoke (A→B), 100 pairs — never an active child under a revoked parent", async () => {
      let orphans = 0;
      for (let i = 0; i < 100; i++) {
        const task = await newTask();
        const ab = await edge(task, orgs.A.orgId, orgs.B.orgId, "active");
        const bc = await edge(task, orgs.B.orgId, orgs.C.orgId, "pending", ab);
        await pair((x, y) => Promise.all([
          acceptTaskDelegation(x, { taskId: task, delegationId: bc, actorUserId: orgs.C.adminUserId }),
          revokeTaskDelegation(y, { taskId: task, delegationId: ab, actorUserId: orgs.A.adminUserId }),
        ]));
        orphans += await liveUnderRevoked(task);
      }
      expect(orphans).toBe(0);
    }, 180_000);
  });
});
