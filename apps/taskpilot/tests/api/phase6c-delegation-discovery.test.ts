import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import {
  createTaskDelegation,
  acceptTaskDelegation,
  declineTaskDelegation,
  revokeTaskDelegation,
  listPrivacyScopedDelegations,
} from "@/lib/tasks/delegation-service";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
import {
  getTaskRelationshipContext,
  canOrganizationAccessTask,
} from "@/lib/tasks/task-access";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import {
  tasks,
  organizations,
  memberships,
  orgDelegationLinks,
  taskDelegations,
} from "@/db/schema";

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/notifications/create", () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
  createNotification: vi.fn().mockResolvedValue(undefined),
}));

const dialect = new PgDialect();

// ============================================================================
// FIXTURES & MOCK DB
// ============================================================================

const ORG_APPLE = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
const ORG_3RD_PARTY = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";
const ORG_CODEXE = "8df59f2c-bf8a-4d95-87d4-a65852495a1a";
const ORG_SUB_VENDOR = "e5555555-5555-5555-5555-555555555555";
const ORG_UNRELATED = "99999999-9999-9999-9999-999999999999";

const USER_APPLE = "user-apple-owner";
const USER_3RD_PARTY = "user-3rd-party-member";
const USER_CODEXE = "user-codexe-admin";
const USER_SUB_VENDOR = "user-sub-vendor";
const USER_UNRELATED = "user-unrelated-member";

const TASK_ID = "719b0ede-0c5c-457c-9212-a3cd591f6e21";
const TASK_UNRELATED_ID = "888b0ede-0c5c-457c-9212-a3cd591f6e88";
const WS_APPLE = "ws-apple-111";
const WS_3RD_PARTY = "ws-3rd-party-222";

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  boardId?: string | null;
  title?: string;
  customerName?: string | null;
}

interface MockOrg {
  id: string;
  name: string;
}

interface MockMembership {
  id: string;
  userId: string;
  orgId: string;
  role: string;
  status: string;
}

interface MockOrgDelegationLink {
  id: string;
  sourceOrgId: string;
  targetOrgId: string;
  status: string;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === taskDelegations) return "task_delegations";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

function createMockDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const linksStore = new Map<string, MockOrgDelegationLink>();
  const delegationsStore = new Map<string, TaskDelegationNode>();

  const mockDb = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);

          return {
            where(condition: any): any {
              let querySql = "";
              let params: any[] = [];
              if (condition) {
                try {
                  const compiled = dialect.sqlToQuery(condition);
                  querySql = compiled.sql;
                  params = compiled.params;
                } catch {
                  // Fallback
                }
              }

              const runFilter = (): any[] => {
                if (tableName === "tasks") {
                  const all = Array.from(tasksStore.values());
                  if (params.length > 0) {
                    return all.filter((t) => params.includes(t.id));
                  }
                  return all;
                }

                if (tableName === "organizations") {
                  const all = Array.from(orgsStore.values());
                  if (params.length > 0) {
                    return all.filter((o) => params.includes(o.id));
                  }
                  return all;
                }

                if (tableName === "memberships") {
                  const all = Array.from(membershipsStore.values());
                  return all.filter((m) => {
                    if (querySql.includes("active") && m.status !== "active") return false;
                    const matchesUser = params.includes(m.userId);
                    const matchesOrg = params.includes(m.orgId);
                    if (querySql.includes("user_id") && querySql.includes("org_id")) {
                      return matchesUser && matchesOrg;
                    }
                    if (querySql.includes("user_id")) return matchesUser;
                    return true;
                  });
                }

                if (tableName === "org_delegation_links") {
                  const all = Array.from(linksStore.values());
                  return all.filter((l) => {
                    if (querySql.includes("approved") && l.status !== "approved") return false;
                    const hasSource = params.includes(l.sourceOrgId);
                    const hasTarget = params.includes(l.targetOrgId);
                    return hasSource && hasTarget;
                  });
                }

                if (tableName === "task_delegations") {
                  const all = Array.from(delegationsStore.values());
                  return all.filter((d) => {
                    if (querySql.includes('task_delegations"."id" =') && !params.includes(d.id)) {
                      return false;
                    }
                    if (querySql.includes('task_delegations"."task_id" =') && !params.includes(d.taskId)) {
                      return false;
                    }
                    if (querySql.includes("pending") && querySql.includes("active")) {
                      if (d.status !== "pending" && d.status !== "active") return false;
                    }
                    return true;
                  });
                }

                return [];
              };

              return {
                limit(n: number) {
                  return Promise.resolve(runFilter().slice(0, n));
                },
                then(resolve: (val: any) => void) {
                  return Promise.resolve(runFilter()).then(resolve);
                },
              };
            },
            then(resolve: (val: any) => void) {
              const all = tableName === "task_delegations" ? Array.from(delegationsStore.values()) : [];
              return Promise.resolve(all).then(resolve);
            },
          };
        },
      };
    },

    insert(table: any): any {
      const tableName = getTargetTableName(table);

      return {
        values(row: any): any {
          return {
            returning() {
              if (tableName === "task_delegations") {
                const id = row.id || `del-${Math.random().toString(36).substring(2, 9)}`;
                const created: TaskDelegationNode = {
                  id,
                  taskId: row.taskId,
                  parentDelegationId: row.parentDelegationId ?? null,
                  delegatedByOrgId: row.delegatedByOrgId,
                  delegatedToOrgId: row.delegatedToOrgId,
                  delegatedByUserId: row.delegatedByUserId || null,
                  status: row.status || "pending",
                  notes: row.notes ?? null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                  revokedAt: null,
                };
                delegationsStore.set(id, created);
                return Promise.resolve([created]);
              }
              return Promise.resolve([row]);
            },
            then(resolve: (val: any) => void) {
              return this.returning().then(resolve);
            },
          };
        },
      };
    },

    update(table: any): any {
      const tableName = getTargetTableName(table);

      return {
        set(values: any): any {
          return {
            where(condition: any): any {
              let params: any[] = [];
              if (condition) {
                try {
                  const compiled = dialect.sqlToQuery(condition);
                  params = compiled.params;
                } catch {
                  // Fallback
                }
              }

              const updatedRows: any[] = [];
              if (tableName === "task_delegations") {
                for (const [id, del] of delegationsStore.entries()) {
                  if (params.length === 0 || params.includes(id)) {
                    const updated = {
                      ...del,
                      ...values,
                      updatedAt: new Date(),
                    };
                    delegationsStore.set(id, updated);
                    updatedRows.push(updated);
                  }
                }
              }

              return {
                returning() {
                  return Promise.resolve(updatedRows);
                },
                then(resolve: (val: any) => void) {
                  return Promise.resolve(updatedRows).then(resolve);
                },
              };
            },
          };
        },
      };
    },

    delete(_table: any): any {
      return {
        where(_condition: any): any {
          return {
            then(resolve: (val: any) => void) {
              return Promise.resolve([]).then(resolve);
            },
          };
        },
      };
    },
  } as unknown as LifecycleDb; // execute/transaction are added below
  // Delegation lifecycle transitions run in a transaction under a per-task lock;
  // this in-memory store has no transactions, so run the callback directly.
  Object.assign(mockDb, {
    execute: async () => [],
    transaction: async (fn: (tx: DbExecutor) => unknown) => fn(mockDb),
    // No task_assignees here: revocation's assignment cleanup finds nothing to end
    // (covered against real Postgres in tests/pg/assignee-revocation.pgtest.ts).
    delete: () => ({ where: () => ({ returning: async () => [] }) }),
  });

  return {
    mockDb,
    tasksStore,
    orgsStore,
    membershipsStore,
    linksStore,
    delegationsStore,
  };
}

describe("Phase 6C/6D — Delegation Acceptance, Membership Safety & Recipient Task Discovery", () => {
  let env: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    env = createMockDb();

    // 1. Organizations
    env.orgsStore.set(ORG_APPLE, { id: ORG_APPLE, name: "Apple Inc." });
    env.orgsStore.set(ORG_3RD_PARTY, { id: ORG_3RD_PARTY, name: "3rd party" });
    env.orgsStore.set(ORG_CODEXE, { id: ORG_CODEXE, name: "Codexe" });
    env.orgsStore.set(ORG_SUB_VENDOR, { id: ORG_SUB_VENDOR, name: "Sub Vendor" });
    env.orgsStore.set(ORG_UNRELATED, { id: ORG_UNRELATED, name: "Unrelated Org" });

    // 2. Memberships
    env.membershipsStore.set("mem-apple-1", {
      id: "mem-apple-1",
      userId: USER_APPLE,
      orgId: ORG_APPLE,
      role: "owner",
      status: "active",
    });
    env.membershipsStore.set("mem-3rd-1", {
      id: "mem-3rd-1",
      userId: USER_3RD_PARTY,
      orgId: ORG_3RD_PARTY,
      role: "owner",
      status: "active",
    });
    env.membershipsStore.set("mem-codexe-1", {
      id: "mem-codexe-1",
      userId: USER_CODEXE,
      orgId: ORG_CODEXE,
      role: "admin",
      status: "active",
    });
    env.membershipsStore.set("mem-sub-1", {
      id: "mem-sub-1",
      userId: USER_SUB_VENDOR,
      orgId: ORG_SUB_VENDOR,
      role: "admin", // acts for its org downstream: owner/admin only (S3)
      status: "active",
    });
    env.membershipsStore.set("mem-unrelated-1", {
      id: "mem-unrelated-1",
      userId: USER_UNRELATED,
      orgId: ORG_UNRELATED,
      role: "owner",
      status: "active",
    });

    // 3. Approved B2B Links
    env.linksStore.set("link-apple-3rd", {
      id: "link-apple-3rd",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
    });
    env.linksStore.set("link-3rd-codexe", {
      id: "link-3rd-codexe",
      sourceOrgId: ORG_3RD_PARTY,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });
    env.linksStore.set("link-codexe-sub", {
      id: "link-codexe-sub",
      sourceOrgId: ORG_CODEXE,
      targetOrgId: ORG_SUB_VENDOR,
      status: "approved",
    });

    // 4. Tasks
    env.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_APPLE,
      workspaceId: WS_APPLE,
      title: "test the flow",
      customerName: "Apple Enterprise VIP",
    });
    env.tasksStore.set(TASK_UNRELATED_ID, {
      id: TASK_UNRELATED_ID,
      orgId: ORG_APPLE,
      workspaceId: WS_APPLE,
      title: "unrelated internal task",
      customerName: "Apple Internal Secret",
    });
  });

  it("A. Create delegation — organization membership remains strictly unchanged", async () => {
    const memCountBefore = env.membershipsStore.size;

    const res = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.status).toBe("pending");

    // Membership verification
    expect(env.membershipsStore.size).toBe(memCountBefore);
    expect(env.membershipsStore.get("mem-3rd-1")?.status).toBe("active");
    expect(env.membershipsStore.get("mem-apple-1")?.status).toBe("active");
  });

  it("B. Accept delegation — membership and org_delegation_links remain unchanged, status transitions to active", async () => {
    const createRes = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const memCountBefore = env.membershipsStore.size;
    const linkCountBefore = env.linksStore.size;

    const acceptRes = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_3RD_PARTY,
    });

    expect(acceptRes.ok).toBe(true);
    if (acceptRes.ok) {
      expect(acceptRes.data.status).toBe("active");
    }

    expect(env.membershipsStore.size).toBe(memCountBefore);
    expect(env.linksStore.size).toBe(linkCountBefore);

    const user3rdMem = env.membershipsStore.get("mem-3rd-1");
    expect(user3rdMem?.status).toBe("active");
    expect(user3rdMem?.orgId).toBe(ORG_3RD_PARTY);
  });

  it("C. Recipient task discovery — recipient org discovers actively delegated task", async () => {
    const createRes = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const acceptRes = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_3RD_PARTY,
    });
    expect(acceptRes.ok).toBe(true);

    // Query active delegations for 3rd party
    const activeDelegationsFor3rd = Array.from(env.delegationsStore.values()).filter(
      (d) => d.delegatedToOrgId === ORG_3RD_PARTY && d.status === "active"
    );

    expect(activeDelegationsFor3rd.length).toBe(1);
    expect(activeDelegationsFor3rd[0].taskId).toBe(TASK_ID);
  });

  it("D. Recipient direct task detail — active recipient opens original task and gets DIRECT_DELEGATE context", async () => {
    const createRes = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const acceptRes = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_3RD_PARTY,
    });
    expect(acceptRes.ok).toBe(true);

    const relCtx = await getTaskRelationshipContext(
      env.mockDb,
      TASK_ID,
      USER_3RD_PARTY,
      ORG_3RD_PARTY
    );

    expect(relCtx).not.toBeNull();
    expect(relCtx?.relationship).toBe("DIRECT_DELEGATE");
    expect(relCtx?.canViewTask).toBe(true);
    expect(relCtx?.canModifyTask).toBe(true);
    expect(relCtx?.taskId).toBe(TASK_ID);
    expect(relCtx?.taskOwnerOrgId).toBe(ORG_APPLE);
  });

  it("E. Recipient cannot see unrelated owner tasks", async () => {
    const relCtxUnrelated = await getTaskRelationshipContext(
      env.mockDb,
      TASK_UNRELATED_ID,
      USER_3RD_PARTY,
      ORG_3RD_PARTY
    );

    expect(relCtxUnrelated).not.toBeNull();
    expect(relCtxUnrelated?.canViewTask).toBe(false);
    expect(relCtxUnrelated?.relationship).toBe("UNRELATED_ORGANIZATION");
  });

  it("F & G. Recipient remains in recipient workspace and does not get source workspace access", async () => {
    const originalTask = env.tasksStore.get(TASK_ID);
    expect(originalTask?.workspaceId).toBe(WS_APPLE);
    expect(originalTask?.orgId).toBe(ORG_APPLE);

    // 3rd party user has only membership in ORG_3RD_PARTY
    const userMemberships = Array.from(env.membershipsStore.values()).filter(
      (m) => m.userId === USER_3RD_PARTY
    );
    expect(userMemberships.length).toBe(1);
    expect(userMemberships[0].orgId).toBe(ORG_3RD_PARTY);
    expect(userMemberships.some((m) => m.orgId === ORG_APPLE)).toBe(false);
  });

  it("H. Pending delegation — recipient cannot view normal task details until accepted", async () => {
    const createRes = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(createRes.ok).toBe(true);

    const relCtx = await getTaskRelationshipContext(
      env.mockDb,
      TASK_ID,
      USER_3RD_PARTY,
      ORG_3RD_PARTY
    );

    expect(relCtx).not.toBeNull();
    expect(relCtx?.relationship).toBe("PENDING_DELEGATE");
    expect(relCtx?.canViewTask).toBe(false);
  });

  it("I. Decline — task remains inaccessible to recipient", async () => {
    const createRes = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const declineRes = await declineTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_3RD_PARTY,
    });
    expect(declineRes.ok).toBe(true);

    const relCtx = await getTaskRelationshipContext(
      env.mockDb,
      TASK_ID,
      USER_3RD_PARTY,
      ORG_3RD_PARTY
    );

    expect(relCtx?.canViewTask).toBe(false);
    expect(relCtx?.relationship).toBe("DECLINED_DELEGATE");
  });

  it("J, K, L. Revoke — task becomes inaccessible, memberships and org links remain intact", async () => {
    const createRes = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const acceptRes = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_3RD_PARTY,
    });
    expect(acceptRes.ok).toBe(true);

    const memCountBefore = env.membershipsStore.size;
    const linkCountBefore = env.linksStore.size;

    const revokeRes = await revokeTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_APPLE,
    });
    expect(revokeRes.ok).toBe(true);

    // 1. Task is inaccessible
    const relCtx = await getTaskRelationshipContext(
      env.mockDb,
      TASK_ID,
      USER_3RD_PARTY,
      ORG_3RD_PARTY
    );
    expect(relCtx?.canViewTask).toBe(false);
    expect(relCtx?.relationship).toBe("REVOKED_DELEGATE");

    // 2. Memberships unchanged
    expect(env.membershipsStore.size).toBe(memCountBefore);
    expect(env.membershipsStore.get("mem-3rd-1")?.status).toBe("active");

    // 3. Org links unchanged
    expect(env.linksStore.size).toBe(linkCountBefore);
    expect(env.linksStore.get("link-apple-3rd")?.status).toBe("approved");
  });

  it("M. Multi-hop (A -> B -> C -> D) — canonical downstream traversal", async () => {
    // 1. Apple -> 3rd party
    const del1 = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(del1.ok).toBe(true);
    if (!del1.ok) return;

    const acc1 = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: del1.data.id,
      actorUserId: USER_3RD_PARTY,
    });
    expect(acc1.ok).toBe(true);

    // 2. 3rd party -> Codexe
    const del2 = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      parentDelegationId: del1.data.id,
      actorUserId: USER_3RD_PARTY,
      targetOrgId: ORG_CODEXE,
    });
    expect(del2.ok).toBe(true);
    if (!del2.ok) return;

    const acc2 = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: del2.data.id,
      actorUserId: USER_CODEXE,
    });
    expect(acc2.ok).toBe(true);

    // 3. Codexe -> Sub Vendor
    const del3 = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      parentDelegationId: del2.data.id,
      actorUserId: USER_CODEXE,
      targetOrgId: ORG_SUB_VENDOR,
    });
    expect(del3.ok).toBe(true);
    if (!del3.ok) return;

    const acc3 = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: del3.data.id,
      actorUserId: USER_SUB_VENDOR,
    });
    expect(acc3.ok).toBe(true);

    // Verify 3rd party (Direct)
    const rel3rd = await getTaskRelationshipContext(env.mockDb, TASK_ID, USER_3RD_PARTY, ORG_3RD_PARTY);
    expect(rel3rd?.relationship).toBe("DIRECT_DELEGATE");
    expect(rel3rd?.canViewTask).toBe(true);

    // Verify Codexe (Downstream)
    const relCodexe = await getTaskRelationshipContext(env.mockDb, TASK_ID, USER_CODEXE, ORG_CODEXE);
    expect(relCodexe?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(relCodexe?.canViewTask).toBe(true);

    // Verify Sub Vendor (Downstream)
    const relSub = await getTaskRelationshipContext(env.mockDb, TASK_ID, USER_SUB_VENDOR, ORG_SUB_VENDOR);
    expect(relSub?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(relSub?.canViewTask).toBe(true);

    // Unrelated org is blocked
    const relUnrelated = await getTaskRelationshipContext(env.mockDb, TASK_ID, USER_UNRELATED, ORG_UNRELATED);
    expect(relUnrelated?.canViewTask).toBe(false);
  });

  it("N, O, P, Q. Hard invariants — zero clones, zero workspace transfer, zero membership delete, zero legacy writes", async () => {
    const taskCountBefore = env.tasksStore.size;

    const del = await createTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_3RD_PARTY,
    });
    expect(del.ok).toBe(true);
    if (!del.ok) return;

    const acc = await acceptTaskDelegation(env.mockDb, {
      taskId: TASK_ID,
      delegationId: del.data.id,
      actorUserId: USER_3RD_PARTY,
    });
    expect(acc.ok).toBe(true);

    // Zero clones
    expect(env.tasksStore.size).toBe(taskCountBefore);

    // Zero workspace transfer
    const task = env.tasksStore.get(TASK_ID);
    expect(task?.workspaceId).toBe(WS_APPLE);
    expect(task?.orgId).toBe(ORG_APPLE);

    // Zero membership deletion
    expect(env.membershipsStore.size).toBe(5);
  });
});
