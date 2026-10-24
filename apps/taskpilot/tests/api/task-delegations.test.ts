import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import {
  createTaskDelegation as createPendingDelegation,
  acceptTaskDelegation,
  declineTaskDelegation,
  revokeTaskDelegation,
  terminateTaskDelegations,
  listPrivacyScopedDelegations,
  mapErrorCodeToStatus,
} from "@/lib/tasks/delegation-service";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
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

const dialect = new PgDialect();

// ============================================================================
// TEST FIXTURES & IN-MEMORY DB EXECUTOR
// ============================================================================

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  title?: string;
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

function createInMemoryDelegationDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const linksStore = new Map<string, MockOrgDelegationLink>();
  const delegationsStore = new Map<string, TaskDelegationNode>();

  let simulateDuplicateKeyConflict = false;

  const mockDb = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);
          if (!tableName) {
            throw new Error("Raw SQL not supported in in-memory test double; fallback to graph algorithms");
          }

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
                    if (querySql.includes("task_delegations\".\"id\" =") && !params.includes(d.id)) {
                      return false;
                    }
                    if (querySql.includes("task_delegations\".\"task_id\" =") && !params.includes(d.taskId)) {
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
                if (simulateDuplicateKeyConflict) {
                  const err: any = new Error("duplicate key value violates unique constraint uq_active_task_delegation_org");
                  err.code = "23505";
                  return Promise.reject(err);
                }

                const id = row.id || `del-${Math.random().toString(36).substring(2, 9)}`;
                const created: TaskDelegationNode = {
                  id,
                  taskId: row.taskId,
                  parentDelegationId: row.parentDelegationId ?? null,
                  delegatedByOrgId: row.delegatedByOrgId,
                  delegatedToOrgId: row.delegatedToOrgId,
                  delegatedByUserId: row.delegatedByUserId,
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
                  if (params.length === 0 || params.includes(id) || params.includes(del.taskId)) {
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
    setSimulateDuplicateKeyConflict(val: boolean) {
      simulateDuplicateKeyConflict = val;
    },
  };
}

// ============================================================================
// PHASE 2 INTEGRATION & SECURITY SUITE
// ============================================================================

describe("Phase 2: Task Delegation API & Authorization Foundation", () => {
  const TASK_ID = "00000000-0000-4000-8000-000000000001";

  // Orgs
  const ORG_A = "11111111-1111-4111-8111-111111111111"; // Owner
  const ORG_B = "22222222-2222-4222-8222-222222222222"; // Contractor B
  const ORG_C = "33333333-3333-4333-8333-333333333333"; // Subcontractor C
  const ORG_D = "44444444-4444-4444-8444-444444444444"; // Subcontractor D
  const ORG_UNAUTHORIZED = "99999999-9999-4999-8999-999999999999";

  // Users
  const USER_A = "user-a-001";
  const USER_B = "user-b-001";
  const USER_C = "user-c-001";
  const USER_D = "user-d-001";

  // New delegations always start pending (recipient consent, S3). Scenarios that need an
  // established edge ask for initialStatus "active": the edge is created and then accepted
  // by the recipient organization's admin, through the real lifecycle.
  const ADMIN_OF: Record<string, string> = { [ORG_B]: USER_B, [ORG_C]: USER_C, [ORG_D]: USER_D };
  async function createTaskDelegation(
    db: Parameters<typeof createPendingDelegation>[0],
    params: Parameters<typeof createPendingDelegation>[1] & { initialStatus?: "pending" | "active" }
  ) {
    const { initialStatus, ...rest } = params;
    const created = await createPendingDelegation(db, rest);
    if (!created.ok || initialStatus !== "active") return created;
    return acceptTaskDelegation(db, { taskId: rest.taskId, delegationId: created.data.id, actorUserId: ADMIN_OF[rest.targetOrgId] });
  }
  const USER_OUTSIDER = "user-outsider-999";

  let testDb: ReturnType<typeof createInMemoryDelegationDb>;

  beforeEach(() => {
    testDb = createInMemoryDelegationDb();

    // Seed task
    testDb.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_A,
      workspaceId: "ws-a",
      title: "Original Canonical Task",
    });

    // Seed organizations
    testDb.orgsStore.set(ORG_A, { id: ORG_A, name: "Org A (Owner)" });
    testDb.orgsStore.set(ORG_B, { id: ORG_B, name: "Org B" });
    testDb.orgsStore.set(ORG_C, { id: ORG_C, name: "Org C" });
    testDb.orgsStore.set(ORG_D, { id: ORG_D, name: "Org D" });
    testDb.orgsStore.set(ORG_UNAUTHORIZED, { id: ORG_UNAUTHORIZED, name: "Org Outsider" });

    // Seed memberships
    testDb.membershipsStore.set("mem-a", { id: "mem-a", userId: USER_A, orgId: ORG_A, role: "owner", status: "active" });
    testDb.membershipsStore.set("mem-b", { id: "mem-b", userId: USER_B, orgId: ORG_B, role: "admin", status: "active" });
    testDb.membershipsStore.set("mem-c", { id: "mem-c", userId: USER_C, orgId: ORG_C, role: "admin", status: "active" }); // acts for its org downstream: owner/admin only (S3)
    testDb.membershipsStore.set("mem-d", { id: "mem-d", userId: USER_D, orgId: ORG_D, role: "admin", status: "active" }); // acts for its org downstream: owner/admin only (S3)

    // Seed approved collaborator circle links
    // A <-> B approved
    testDb.linksStore.set("link-a-b", { id: "link-a-b", sourceOrgId: ORG_A, targetOrgId: ORG_B, status: "approved" });
    // A <-> C approved
    testDb.linksStore.set("link-a-c", { id: "link-a-c", sourceOrgId: ORG_A, targetOrgId: ORG_C, status: "approved" });
    // B <-> C approved
    testDb.linksStore.set("link-b-c", { id: "link-b-c", sourceOrgId: ORG_B, targetOrgId: ORG_C, status: "approved" });
    // C <-> D approved
    testDb.linksStore.set("link-c-d", { id: "link-c-d", sourceOrgId: ORG_C, targetOrgId: ORG_D, status: "approved" });
    // B <-> D approved
    testDb.linksStore.set("link-b-d", { id: "link-b-d", sourceOrgId: ORG_B, targetOrgId: ORG_D, status: "approved" });
  });

  // --------------------------------------------------------------------------
  // SCENARIO 1: A creates A -> B successfully
  // --------------------------------------------------------------------------
  it("Scenario 1: A creates A -> B successfully", async () => {
    const res = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.delegatedByOrgId).toBe(ORG_A);
    expect(res.data.delegatedToOrgId).toBe(ORG_B);
    expect(res.data.parentDelegationId).toBeNull();
    expect(res.data.status).toBe("pending");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 2: A creates A -> B and A -> C (sibling root delegations)
  // --------------------------------------------------------------------------
  it("Scenario 2: A creates A -> B and A -> C siblings", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);

    const resAC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_C,
      initialStatus: "active",
    });

    expect(resAC.ok).toBe(true);
    if (!resAC.ok) return;
    expect(resAC.data.delegatedByOrgId).toBe(ORG_A);
    expect(resAC.data.delegatedToOrgId).toBe(ORG_C);
    expect(resAC.data.parentDelegationId).toBeNull();
  });

  // --------------------------------------------------------------------------
  // SCENARIO 3: B creates B -> C using A -> B as parent
  // --------------------------------------------------------------------------
  it("Scenario 3: B creates downstream B -> C using A -> B as parent", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
      initialStatus: "active",
    });

    expect(resBC.ok).toBe(true);
    if (!resBC.ok) return;
    expect(resBC.data.delegatedByOrgId).toBe(ORG_B);
    expect(resBC.data.delegatedToOrgId).toBe(ORG_C);
    expect(resBC.data.parentDelegationId).toBe(resAB.data.id);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 4: C creates C -> D downstream
  // --------------------------------------------------------------------------
  it("Scenario 4: C creates C -> D downstream", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
      initialStatus: "active",
    });
    expect(resBC.ok).toBe(true);
    if (!resBC.ok) return;

    const resCD = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_D,
      parentDelegationId: resBC.data.id,
      initialStatus: "active",
    });

    expect(resCD.ok).toBe(true);
    if (!resCD.ok) return;
    expect(resCD.data.delegatedByOrgId).toBe(ORG_C);
    expect(resCD.data.delegatedToOrgId).toBe(ORG_D);
    expect(resCD.data.parentDelegationId).toBe(resBC.data.id);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 5: A cannot create downstream delegation as if it were B
  // --------------------------------------------------------------------------
  it("Scenario 5: A cannot create downstream delegation as if it were B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    // A tries to delegate downstream from B's node
    const res = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("CALLER_NOT_DELEGATED_TO");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 6: C cannot create B -> D
  // --------------------------------------------------------------------------
  it("Scenario 6: C cannot create B -> D", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    // C tries to delegate downstream from B's node
    const res = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_D,
      parentDelegationId: resAB.data.id,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("CALLER_NOT_DELEGATED_TO");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 7: B cannot create root delegation A -> C
  // --------------------------------------------------------------------------
  it("Scenario 7: B cannot create root delegation A -> C", async () => {
    const res = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: null,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("ROOT_DELEGATION_NOT_OWNER");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 8: Duplicate A -> B is rejected
  // --------------------------------------------------------------------------
  it("Scenario 8: Duplicate A -> B is rejected", async () => {
    const res1 = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      parentDelegationId: null,
      initialStatus: "active",
    });
    expect(res1.ok).toBe(true);

    const res2 = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      parentDelegationId: null,
    });

    expect(res2.ok).toBe(false);
    if (res2.ok) return;
    expect(res2.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 9: A -> B and A -> C followed by C -> B is rejected
  // --------------------------------------------------------------------------
  it("Scenario 9: A -> B and A -> C followed by C -> B is rejected (duplicate participant)", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);

    const resAC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_C,
      initialStatus: "active",
    });
    expect(resAC.ok).toBe(true);
    if (!resAC.ok) return;

    const resCB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_B,
      parentDelegationId: resAC.data.id,
    });

    expect(resCB.ok).toBe(false);
    if (resCB.ok) return;
    expect(resCB.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 10: A -> B -> C -> A is rejected (cycle back to owner)
  // --------------------------------------------------------------------------
  it("Scenario 10: A -> B -> C -> A is rejected (cycle back to owner)", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
      initialStatus: "active",
    });
    expect(resBC.ok).toBe(true);
    if (!resBC.ok) return;

    const resCA = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_A,
      parentDelegationId: resBC.data.id,
    });

    expect(resCA.ok).toBe(false);
    if (resCA.ok) return;
    expect(resCA.code).toBe("TARGET_IS_OWNER");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 11: A -> B -> C -> D -> B is rejected (cycle in subtree)
  // --------------------------------------------------------------------------
  it("Scenario 11: A -> B -> C -> D -> B is rejected (cycle in subtree)", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
      initialStatus: "active",
    });
    expect(resBC.ok).toBe(true);
    if (!resBC.ok) return;

    const resCD = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_D,
      parentDelegationId: resBC.data.id,
      initialStatus: "active",
    });
    expect(resCD.ok).toBe(true);
    if (!resCD.ok) return;

    const resDB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_D,
      targetOrgId: ORG_B,
      parentDelegationId: resCD.data.id,
    });

    expect(resDB.ok).toBe(false);
    if (resDB.ok) return;
    expect(["CYCLE_DETECTED", "DUPLICATE_ACTIVE_ORGANIZATION"]).toContain(resDB.code);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 12: Revoked B cannot be used as an active parent
  // --------------------------------------------------------------------------
  it("Scenario 12: Revoked B cannot be used as an active parent", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    // Revoke A -> B
    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_A,
    });
    expect(revRes.ok).toBe(true);

    // Try to delegate downstream from revoked parent
    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
    });

    expect(resBC.ok).toBe(false);
    if (resBC.ok) return;
    expect(resBC.code).toBe("PARENT_NOT_ACTIVE");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 13: B can accept A -> B
  // --------------------------------------------------------------------------
  it("Scenario 13: B can accept A -> B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const acceptRes = await acceptTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_B,
    });

    expect(acceptRes.ok).toBe(true);
    if (!acceptRes.ok) return;
    expect(acceptRes.data.status).toBe("active");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 14: C cannot accept A -> B
  // --------------------------------------------------------------------------
  it("Scenario 14: C cannot accept A -> B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const acceptRes = await acceptTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_C,
    });

    expect(acceptRes.ok).toBe(false);
    if (acceptRes.ok) return;
    expect(acceptRes.code).toBe("NOT_AUTHORIZED");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 15: B can decline A -> B
  // --------------------------------------------------------------------------
  it("Scenario 15: B can decline A -> B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const declineRes = await declineTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_B,
    });

    expect(declineRes.ok).toBe(true);
    if (!declineRes.ok) return;
    expect(declineRes.data.status).toBe("declined");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 16: C cannot decline A -> B
  // --------------------------------------------------------------------------
  it("Scenario 16: C cannot decline A -> B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const declineRes = await declineTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_C,
    });

    expect(declineRes.ok).toBe(false);
    if (declineRes.ok) return;
    expect(declineRes.code).toBe("NOT_AUTHORIZED");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 17: A can revoke A -> B
  // --------------------------------------------------------------------------
  it("Scenario 17: A can revoke A -> B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_A,
    });

    expect(revRes.ok).toBe(true);
    if (!revRes.ok) return;
    expect(revRes.data.revokedDelegationIds).toContain(resAB.data.id);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 18: B can revoke B -> C
  // --------------------------------------------------------------------------
  it("Scenario 18: B can revoke B -> C", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
      initialStatus: "active",
    });
    expect(resBC.ok).toBe(true);
    if (!resBC.ok) return;

    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resBC.data.id,
      actorUserId: USER_B,
    });

    expect(revRes.ok).toBe(true);
    if (!revRes.ok) return;
    expect(revRes.data.revokedDelegationIds).toEqual([resBC.data.id]);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 19: C cannot revoke upstream A -> B
  // --------------------------------------------------------------------------
  it("Scenario 19: C cannot revoke upstream A -> B", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_C,
    });

    expect(revRes.ok).toBe(false);
    if (revRes.ok) return;
    expect(revRes.code).toBe("NOT_AUTHORIZED");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 20: Revoking B identifies B + all descendants
  // --------------------------------------------------------------------------
  it("Scenario 20: Revoking B identifies B + all descendants (B -> C -> D)", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resBC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: resAB.data.id,
      initialStatus: "active",
    });
    expect(resBC.ok).toBe(true);
    if (!resBC.ok) return;

    const resCD = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_D,
      parentDelegationId: resBC.data.id,
      initialStatus: "active",
    });
    expect(resCD.ok).toBe(true);
    if (!resCD.ok) return;

    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_A,
    });

    expect(revRes.ok).toBe(true);
    if (!revRes.ok) return;
    expect(revRes.data.revokedDelegationIds).toContain(resAB.data.id);
    expect(revRes.data.revokedDelegationIds).toContain(resBC.data.id);
    expect(revRes.data.revokedDelegationIds).toContain(resCD.data.id);
    expect(revRes.data.revokedCount).toBe(3);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 21: Revoking B does not revoke sibling C
  // --------------------------------------------------------------------------
  it("Scenario 21: Revoking B does not revoke sibling C (A -> B and A -> C)", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const resAC = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_C,
      initialStatus: "active",
    });
    expect(resAC.ok).toBe(true);
    if (!resAC.ok) return;

    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_A,
    });

    expect(revRes.ok).toBe(true);
    if (!revRes.ok) return;
    expect(revRes.data.revokedDelegationIds).toEqual([resAB.data.id]);
    expect(revRes.data.revokedDelegationIds).not.toContain(resAC.data.id);
    // Sibling C remains active in store
    const cNode = testDb.delegationsStore.get(resAC.data.id);
    expect(cNode?.status).toBe("active");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 22: Re-delegation to B is possible after B's previous delegation is revoked
  // --------------------------------------------------------------------------
  it("Scenario 22: Re-delegation to B is possible after B's previous delegation is revoked", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    // Revoke B
    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_A,
    });
    expect(revRes.ok).toBe(true);

    // Now re-delegate to B should succeed
    const resAB2 = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      parentDelegationId: null,
    });

    expect(resAB2.ok).toBe(true);
    if (!resAB2.ok) return;
    expect(resAB2.data.delegatedToOrgId).toBe(ORG_B);
    expect(resAB2.data.status).toBe("pending");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 23: Historical delegation records remain after revocation
  // --------------------------------------------------------------------------
  it("Scenario 23: Historical delegation records remain after revocation (status=revoked, revokedAt set)", async () => {
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      initialStatus: "active",
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const revRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_A,
    });
    expect(revRes.ok).toBe(true);

    // Record remains in store
    const record = testDb.delegationsStore.get(resAB.data.id);
    expect(record).toBeDefined();
    expect(record?.status).toBe("revoked");
    expect(record?.revokedAt).toBeInstanceOf(Date);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 24: Concurrent duplicate delegation attempts are safely handled
  // --------------------------------------------------------------------------
  it("Scenario 24: Concurrent duplicate delegation attempts safely trap PostgreSQL unique constraint (23505)", async () => {
    testDb.setSimulateDuplicateKeyConflict(true);

    const res = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
      parentDelegationId: null,
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 25: Unauthorized users cannot create/accept/decline/revoke delegations
  // --------------------------------------------------------------------------
  it("Scenario 25: Unauthorized users cannot create/accept/decline/revoke delegations", async () => {
    const createRes = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_OUTSIDER,
      targetOrgId: ORG_B,
    });
    expect(createRes.ok).toBe(false);

    // Seed an active delegation for testing accept/decline/revoke
    const resAB = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) return;

    const acceptRes = await acceptTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_OUTSIDER,
    });
    expect(acceptRes.ok).toBe(false);
    if (acceptRes.ok) return;
    expect(acceptRes.code).toBe("NOT_AUTHORIZED");

    const declineRes = await declineTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_OUTSIDER,
    });
    expect(declineRes.ok).toBe(false);
    if (declineRes.ok) return;
    expect(declineRes.code).toBe("NOT_AUTHORIZED");

    const revokeRes = await revokeTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      delegationId: resAB.data.id,
      actorUserId: USER_OUTSIDER,
    });
    expect(revokeRes.ok).toBe(false);
    if (revokeRes.ok) return;
    expect(revokeRes.code).toBe("NOT_AUTHORIZED");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 26: Legacy cloned-task creation is NOT triggered by the new API
  // --------------------------------------------------------------------------
  it("Scenario 26: Legacy cloned-task creation is NOT triggered by the new API", async () => {
    const tasksCountBefore = testDb.tasksStore.size;

    const res = await createTaskDelegation(testDb.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });

    expect(res.ok).toBe(true);
    // Verified: No new task created, tasksStore remains unchanged in size (one original task)
    expect(testDb.tasksStore.size).toBe(tasksCountBefore);
  });

  // --------------------------------------------------------------------------
  // SECURITY TESTING: Horizontal Privilege Escalation
  // --------------------------------------------------------------------------
  describe("Security Testing: Horizontal Privilege Escalation", () => {
    it("Downstream organization user cannot submit arbitrary delegation_id from other trees", async () => {
      // Create delegation on task A
      const resAB = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_A,
        targetOrgId: ORG_B,
        initialStatus: "active",
      });
      expect(resAB.ok).toBe(true);

      // User B tries to use a non-existent parent on this task
      const res = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_B,
        targetOrgId: ORG_C,
        parentDelegationId: "non-existent-delegation-id",
      });

      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.code).toBe("PARENT_NOT_FOUND");
    });

    it("User from Org C cannot modify or decline A -> B delegation", async () => {
      const resAB = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_A,
        targetOrgId: ORG_B,
      });
      expect(resAB.ok).toBe(true);
      if (!resAB.ok) return;

      const res = await declineTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        delegationId: resAB.data.id,
        actorUserId: USER_C,
      });

      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.code).toBe("NOT_AUTHORIZED");
    });
  });

  // --------------------------------------------------------------------------
  // OWNER FORCE TERMINATION
  // --------------------------------------------------------------------------
  describe("Owner Force Termination", () => {
    it("Task owner admin/owner terminates all delegations on task", async () => {
      const resAB = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_A,
        targetOrgId: ORG_B,
        initialStatus: "active",
      });
      expect(resAB.ok).toBe(true);
      if (!resAB.ok) return;

      const resBC = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_B,
        targetOrgId: ORG_C,
        parentDelegationId: resAB.data.id,
        initialStatus: "active",
      });
      expect(resBC.ok).toBe(true);

      const res = await terminateTaskDelegations(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_A,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.data.terminatedCount).toBe(2);

      expect(testDb.delegationsStore.get(resAB.data.id)?.status).toBe("revoked");
      expect(testDb.delegationsStore.get(resBC.data?.id!)?.status).toBe("revoked");
    });

    it("Non-owner organization cannot terminate delegations", async () => {
      const res = await terminateTaskDelegations(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_B,
      });

      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.code).toBe("NOT_AUTHORIZED");
    });
  });

  // --------------------------------------------------------------------------
  // PRIVACY BOUNDARIES
  // --------------------------------------------------------------------------
  describe("Privacy Scoped List Boundaries", () => {
    it("Downstream organization B only sees incoming and direct outgoing delegations", async () => {
      // A -> B
      const resAB = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_A,
        targetOrgId: ORG_B,
        initialStatus: "active",
      });
      expect(resAB.ok).toBe(true);
      if (!resAB.ok) return;

      // A -> C (sibling)
      const resAC = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_A,
        targetOrgId: ORG_C,
        initialStatus: "active",
      });
      expect(resAC.ok).toBe(true);
      if (!resAC.ok) return;

      // C -> D (deep descendant under sibling)
      const resCD = await createTaskDelegation(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_C,
        targetOrgId: ORG_D,
        parentDelegationId: resAC.data.id,
        initialStatus: "active",
      });
      expect(resCD.ok).toBe(true);
      if (!resCD.ok) return;

      // Actor USER_B lists delegations
      const res = await listPrivacyScopedDelegations(testDb.mockDb, {
        taskId: TASK_ID,
        actorUserId: USER_B,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const ids = res.data.map((d) => d.id);
      expect(ids).toContain(resAB.data.id);
      // B does NOT see sibling A -> C or deep descendant C -> D
      expect(ids).not.toContain(resAC.data.id);
      expect(ids).not.toContain(resCD.data.id);
    });
  });

  // --------------------------------------------------------------------------
  // HTTP ERROR STATUS CODES MAPPING
  // --------------------------------------------------------------------------
  describe("API Response & Error Mapping", () => {
    it("maps domain error codes to correct HTTP status codes", () => {
      expect(mapErrorCodeToStatus("TASK_NOT_FOUND")).toBe(404);
      expect(mapErrorCodeToStatus("TARGET_ORGANIZATION_NOT_FOUND")).toBe(404);
      expect(mapErrorCodeToStatus("DELEGATION_NOT_FOUND")).toBe(404);
      expect(mapErrorCodeToStatus("NOT_AUTHORIZED")).toBe(403);
      expect(mapErrorCodeToStatus("ROOT_DELEGATION_NOT_OWNER")).toBe(403);
      expect(mapErrorCodeToStatus("CALLER_NOT_DELEGATED_TO")).toBe(403);
      expect(mapErrorCodeToStatus("TARGET_ORGANIZATION_NOT_ALLOWED")).toBe(403);
      expect(mapErrorCodeToStatus("DUPLICATE_ACTIVE_ORGANIZATION")).toBe(409);
      expect(mapErrorCodeToStatus("CYCLE_DETECTED")).toBe(400);
      expect(mapErrorCodeToStatus("SELF_DELEGATION")).toBe(400);
      expect(mapErrorCodeToStatus("PARENT_NOT_ACTIVE")).toBe(400);
    });
  });
});
