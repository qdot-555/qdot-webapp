import { describe, expect, it, vi } from "vitest";
import {
  acceptTaskDelegation,
  createTaskDelegation,
  declineTaskDelegation,
  revokeTaskDelegation,
  terminateTaskDelegations,
} from "@/lib/tasks/delegation-service";
import { makeFakeDb, type FakeQuery } from "../../helpers/fake-db";

// Agreed policy:
// - only owners/admins of the acting organization create or revoke delegations;
// - only owners/admins of the recipient organization accept or decline;
// - a new delegation is always pending until the recipient accepts (consent);
// - every lifecycle transition runs in a transaction under a per-task lock and
//   only moves rows that are still in the expected state.

vi.mock("@/lib/audit/log", () => ({ logAuditEvent: async () => {} }));

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const TASK = "00000000-0000-4000-8000-0000000000f1";
const D_AB = "00000000-0000-4000-8000-0000000000d1";
const D_BC = "00000000-0000-4000-8000-0000000000d2";

type Node = { id: string; parent: string | null; by: string; to: string; status: string };
const node = (n: Node) => ({
  id: n.id, taskId: TASK, parentDelegationId: n.parent, delegatedByOrgId: n.by, delegatedToOrgId: n.to,
  delegatedByUserId: "u", status: n.status, notes: null, createdAt: new Date(), updatedAt: new Date(), revokedAt: null,
});

function setup(roles: Record<string, string>, nodes: Node[]) {
  const rows = nodes.map(node);
  return makeFakeDb((q: FakeQuery) => {
    if (q.op === "execute") return [];
    if (q.op === "insert" && q.table === "task_delegations") return [{ ...(q.values as object), id: "new-delegation" }];
    if (q.op === "update" && q.table === "task_delegations") return rows.map((r) => ({ ...r, ...q.set }));
    if (q.table === "tasks") return [{ id: TASK, orgId: A, workspaceId: "ws-a", title: "T", boardId: "b" }];
    if (q.table === "organizations") return [{ id: q.params[0], name: "Org" }];
    if (q.table === "org_delegation_links") return [{ id: "link" }];
    if (q.table === "memberships") {
      const org = [A, B, C].find((o) => q.params.includes(o));
      return org && roles[org] ? [{ role: roles[org], orgId: org }] : [];
    }
    if (q.table === "(raw-sql)") throw new Error("use in-memory subtree");
    if (q.table === "task_delegations")
      return q.sql.includes('"task_delegations"."id" =') ? rows.filter((r) => q.params.includes(r.id)) : rows;
    return [];
  });
}

const lifecycleGuarded = (db: ReturnType<typeof setup>) => {
  expect(db.transactions).toBe(1);
  expect(db.log.some((q) => q.op === "execute" && /pg_advisory_xact_lock/.test(q.sql))).toBe(true);
};

describe("create", () => {
  it("a plain member of the owner org cannot create a root delegation", async () => {
    const db = setup({ [A]: "member" }, []);
    const r = await createTaskDelegation(db, { taskId: TASK, actorUserId: "u", targetOrgId: B });
    expect(r).toMatchObject({ ok: false, code: "ROOT_DELEGATION_NOT_OWNER" });
    expect(db.log.some((q) => q.op === "insert")).toBe(false);
  });

  it("an owner-org admin creates it, always as pending", async () => {
    const db = setup({ [A]: "admin" }, []);
    const r = await createTaskDelegation(db, { taskId: TASK, actorUserId: "u", targetOrgId: B, initialStatus: "active" } as never);
    expect(r.ok).toBe(true);
    expect((db.log.find((q) => q.op === "insert")!.values as { status: string }).status).toBe("pending");
    lifecycleGuarded(db);
  });

  it("a plain member of the recipient org cannot delegate further downstream", async () => {
    const db = setup({ [B]: "member" }, [{ id: D_AB, parent: null, by: A, to: B, status: "active" }]);
    const r = await createTaskDelegation(db, { taskId: TASK, actorUserId: "u", targetOrgId: C, parentDelegationId: D_AB });
    expect(r).toMatchObject({ ok: false, code: "CALLER_NOT_DELEGATED_TO" });
    expect(db.log.some((q) => q.op === "insert")).toBe(false);
  });

  it("a recipient-org admin can delegate downstream from an active parent", async () => {
    const db = setup({ [B]: "admin" }, [{ id: D_AB, parent: null, by: A, to: B, status: "active" }]);
    const r = await createTaskDelegation(db, { taskId: TASK, actorUserId: "u", targetOrgId: C, parentDelegationId: D_AB });
    expect(r.ok).toBe(true);
    lifecycleGuarded(db);
  });
});

describe("accept / decline", () => {
  const pending = [{ id: D_AB, parent: null, by: A, to: B, status: "pending" }];

  it("a plain member of the recipient org cannot accept", async () => {
    const db = setup({ [B]: "member" }, pending);
    expect(await acceptTaskDelegation(db, { taskId: TASK, delegationId: D_AB, actorUserId: "u" }))
      .toMatchObject({ ok: false, code: "NOT_AUTHORIZED" });
    expect(db.log.some((q) => q.op === "update")).toBe(false);
  });

  it("a plain member of the recipient org cannot decline", async () => {
    const db = setup({ [B]: "member" }, pending);
    expect(await declineTaskDelegation(db, { taskId: TASK, delegationId: D_AB, actorUserId: "u" }))
      .toMatchObject({ ok: false, code: "NOT_AUTHORIZED" });
  });

  it("a recipient-org admin accepts; the update only moves a still-pending row", async () => {
    const db = setup({ [B]: "admin" }, pending);
    const r = await acceptTaskDelegation(db, { taskId: TASK, delegationId: D_AB, actorUserId: "u" });
    expect(r.ok).toBe(true);
    const upd = db.log.find((q) => q.op === "update")!;
    expect(upd.sql).toMatch(/"task_delegations"\."status" = \$\d/);
    expect(upd.params).toContain("pending");
    lifecycleGuarded(db);
  });

  it("cannot accept under a parent that is no longer active", async () => {
    const db = setup({ [C]: "admin" }, [
      { id: D_AB, parent: null, by: A, to: B, status: "revoked" },
      { id: D_BC, parent: D_AB, by: B, to: C, status: "pending" },
    ]);
    expect(await acceptTaskDelegation(db, { taskId: TASK, delegationId: D_BC, actorUserId: "u" }))
      .toMatchObject({ ok: false, code: "ANCESTOR_NOT_ACTIVE" });
    expect(db.log.some((q) => q.op === "update")).toBe(false);
  });
});

describe("revoke / terminate", () => {
  const chain = [
    { id: D_AB, parent: null, by: A, to: B, status: "active" },
    { id: D_BC, parent: D_AB, by: B, to: C, status: "active" },
  ];

  it("a plain member of the owner org cannot revoke", async () => {
    const db = setup({ [A]: "member" }, chain);
    expect(await revokeTaskDelegation(db, { taskId: TASK, delegationId: D_AB, actorUserId: "u" }))
      .toMatchObject({ ok: false, code: "NOT_AUTHORIZED" });
    expect(db.log.some((q) => q.op === "update")).toBe(false);
  });

  it("a plain member of the delegating org cannot revoke its downstream edge", async () => {
    const db = setup({ [B]: "member" }, chain);
    expect(await revokeTaskDelegation(db, { taskId: TASK, delegationId: D_BC, actorUserId: "u" }))
      .toMatchObject({ ok: false, code: "NOT_AUTHORIZED" });
  });

  it("an owner-org admin revokes the subtree, touching only pending/active rows", async () => {
    const db = setup({ [A]: "admin" }, chain);
    const r = await revokeTaskDelegation(db, { taskId: TASK, delegationId: D_AB, actorUserId: "u" });
    expect(r.ok).toBe(true);
    const upd = db.log.find((q) => q.op === "update")!;
    expect(upd.params).toEqual(expect.arrayContaining([D_AB, D_BC, "pending", "active"]));
    lifecycleGuarded(db);
  });

  it("a delegating-org admin revokes its own downstream edge", async () => {
    const db = setup({ [B]: "admin" }, chain);
    expect((await revokeTaskDelegation(db, { taskId: TASK, delegationId: D_BC, actorUserId: "u" })).ok).toBe(true);
  });

  it("a declined delegation cannot be revoked (its history is kept)", async () => {
    const db = setup({ [A]: "admin" }, [{ id: D_AB, parent: null, by: A, to: B, status: "declined" }]);
    expect(await revokeTaskDelegation(db, { taskId: TASK, delegationId: D_AB, actorUserId: "u" }))
      .toMatchObject({ ok: false, code: "DELEGATION_NOT_REVOCABLE" });
    expect(db.log.some((q) => q.op === "update")).toBe(false);
  });

  it("terminate runs under the task lock", async () => {
    const db = setup({ [A]: "owner" }, chain);
    expect((await terminateTaskDelegations(db, { taskId: TASK, actorUserId: "u" })).ok).toBe(true);
    lifecycleGuarded(db);
  });
});
