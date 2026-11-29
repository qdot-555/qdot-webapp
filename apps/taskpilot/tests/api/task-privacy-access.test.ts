// Partner organizations here are represented by an admin: a partner's members and viewers reach a
// shared task only when assigned to it (tested in task-field-permissions and delegation-routes tests).
import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import {
  getTaskRelationshipContext,
  canUserAccessTask,
  canOrganizationAccessTask,
  filterCustomersForRelationship,
  filterAssigneesForRelationship,
  filterDelegationsForRelationship,
  sanitizeTaskForCaller,
  validateCollaboratorTaskMutation,
  type TaskAssigneeLite,
  type TaskCustomerLite,
} from "@/lib/tasks/task-access";
import {
  tasks,
  organizations,
  memberships,
  orgDelegationLinks,
  taskDelegations,
  taskAssignees,
  taskCustomers,
  customers,
} from "@/db/schema";

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const dialect = new PgDialect();

// ============================================================================
// TEST FIXTURES & IN-MEMORY TEST DATABASE
// ============================================================================

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  boardId?: string;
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

interface MockCustomer {
  id: string;
  customerName: string;
  companyName?: string | null;
  email?: string | null;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === taskDelegations) return "task_delegations";
  if (table === taskAssignees) return "task_assignees";
  if (table === taskCustomers) return "task_customers";
  if (table === customers) return "customers";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

function createInMemoryPrivacyDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const delegationsStore = new Map<string, TaskDelegationNode>();
  const assigneesStore = new Map<string, TaskAssigneeLite>();
  const customersStore = new Map<string, MockCustomer>();

  const mockDb: DbExecutor = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);
          if (!tableName) {
            throw new Error("Raw SQL not supported in in-memory test double");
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
                    return all.filter((t) => params.includes(t.id) || params.includes(t.orgId));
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

                if (tableName === "task_delegations") {
                  const all = Array.from(delegationsStore.values());
                  return all.filter((d) => {
                    if (querySql.includes("task_delegations\".\"id\" =") && !params.includes(d.id)) {
                      return false;
                    }
                    if (querySql.includes("task_delegations\".\"task_id\" =") && !params.includes(d.taskId)) {
                      return false;
                    }
                    return true;
                  });
                }

                if (tableName === "task_assignees") {
                  return Array.from(assigneesStore.values());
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
    insert(): any {
      return { values: () => ({ returning: () => Promise.resolve([]) }) };
    },
    update(): any {
      return { set: () => ({ where: () => Promise.resolve([]) }) };
    },
  };

  return {
    mockDb,
    tasksStore,
    orgsStore,
    membershipsStore,
    delegationsStore,
    assigneesStore,
    customersStore,
  };
}

// ============================================================================
// PHASE 3 PRIVACY & ACCESS TEST SUITE
// ============================================================================

describe("Phase 3: Relationship-Scoped Task Access & Privacy", () => {
  const TASK_ID = "00000000-0000-4000-8000-000000000001";
  const BOARD_ID = "00000000-0000-4000-8000-000000000099";

  // Orgs
  const ORG_A = "11111111-1111-4111-8111-111111111111"; // Original Owner
  const ORG_B = "22222222-2222-4222-8222-222222222222"; // Direct Delegate
  const ORG_C = "33333333-3333-4333-8333-333333333333"; // Downstream Subcontractor
  const ORG_D = "44444444-4444-4444-8444-444444444444"; // Deep Downstream Delegate
  const ORG_E = "55555555-5555-4555-8555-555555555555"; // Sibling branch under A
  const ORG_X = "99999999-9999-4999-8999-999999999999"; // Unrelated Outsider

  // Users
  const USER_A = "user-a-001";
  const USER_B = "user-b-001";
  const USER_B2 = "user-b-002";
  const USER_C = "user-c-001";
  const USER_D = "user-d-001";
  const USER_E = "user-e-001";
  const USER_X = "user-x-999";

  let testDb: ReturnType<typeof createInMemoryPrivacyDb>;

  beforeEach(() => {
    testDb = createInMemoryPrivacyDb();

    // 1. Seed Task
    testDb.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_A,
      workspaceId: "ws-a",
      boardId: BOARD_ID,
      title: "Confidential Client Architecture Task",
      customerName: "Apple Inc.",
    });

    // 2. Seed Orgs
    testDb.orgsStore.set(ORG_A, { id: ORG_A, name: "Org A (Owner)" });
    testDb.orgsStore.set(ORG_B, { id: ORG_B, name: "Org B" });
    testDb.orgsStore.set(ORG_C, { id: ORG_C, name: "Org C" });
    testDb.orgsStore.set(ORG_D, { id: ORG_D, name: "Org D" });
    testDb.orgsStore.set(ORG_E, { id: ORG_E, name: "Org E" });
    testDb.orgsStore.set(ORG_X, { id: ORG_X, name: "Org X" });

    // 3. Seed Memberships
    testDb.membershipsStore.set("mem-a", { id: "mem-a", userId: USER_A, orgId: ORG_A, role: "owner", status: "active" });
    testDb.membershipsStore.set("mem-b", { id: "mem-b", userId: USER_B, orgId: ORG_B, role: "admin", status: "active" });
    testDb.membershipsStore.set("mem-b2", { id: "mem-b2", userId: USER_B2, orgId: ORG_B, role: "admin", status: "active" });
    testDb.membershipsStore.set("mem-c", { id: "mem-c", userId: USER_C, orgId: ORG_C, role: "admin", status: "active" });
    testDb.membershipsStore.set("mem-d", { id: "mem-d", userId: USER_D, orgId: ORG_D, role: "admin", status: "active" });
    testDb.membershipsStore.set("mem-e", { id: "mem-e", userId: USER_E, orgId: ORG_E, role: "admin", status: "active" });
    testDb.membershipsStore.set("mem-x", { id: "mem-x", userId: USER_X, orgId: ORG_X, role: "admin", status: "active" });
  });

  // --------------------------------------------------------------------------
  // SCENARIO 1: A owns task. A can access task.
  // --------------------------------------------------------------------------
  it("Scenario 1: A owns task. A can access task", async () => {
    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_A);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("OWNER");
    expect(ctx?.canViewTask).toBe(true);
    expect(ctx?.canViewCustomer).toBe(true);
    expect(ctx?.canModifyTask).toBe(true);

    const canAccess = await canUserAccessTask(testDb.mockDb, TASK_ID, USER_A);
    expect(canAccess).toBe(true);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 2: B has active A -> B delegation. B can access task.
  // --------------------------------------------------------------------------
  it("Scenario 2: B has active A -> B delegation. B can access task", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
    expect(ctx?.canViewCustomer).toBe(false); // Customer identity masked for B!
  });

  // --------------------------------------------------------------------------
  // SCENARIO 3: C has active B -> C delegation. C can access task.
  // --------------------------------------------------------------------------
  it("Scenario 3: C has active B -> C delegation. C can access task", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
    expect(ctx?.canViewCustomer).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 4: D has active C -> D delegation. D can access task.
  // --------------------------------------------------------------------------
  it("Scenario 4: D has active C -> D delegation. D can access task", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-cd", {
      id: "del-cd",
      taskId: TASK_ID,
      parentDelegationId: "del-bc",
      delegatedByOrgId: ORG_C,
      delegatedToOrgId: ORG_D,
      delegatedByUserId: USER_C,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_D);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 5: Unrelated organization X attempts access. Denied.
  // --------------------------------------------------------------------------
  it("Scenario 5: Unrelated organization X attempts access. Denied", async () => {
    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_X);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(ctx?.canViewTask).toBe(false);

    const canAccess = await canUserAccessTask(testDb.mockDb, TASK_ID, USER_X);
    expect(canAccess).toBe(false);

    const orgAccess = await canOrganizationAccessTask(testDb.mockDb, TASK_ID, ORG_X);
    expect(orgAccess).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 6: Pending B attempts task access. Denied.
  // --------------------------------------------------------------------------
  it("Scenario 6: Pending B attempts task access. Denied", async () => {
    testDb.delegationsStore.set("del-ab-pending", {
      id: "del-ab-pending",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "pending",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("PENDING_DELEGATE");
    expect(ctx?.canViewTask).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 7: Declined B attempts access. Denied.
  // --------------------------------------------------------------------------
  it("Scenario 7: Declined B attempts access. Denied", async () => {
    testDb.delegationsStore.set("del-ab-declined", {
      id: "del-ab-declined",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "declined",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B);
    expect(ctx).toBeDefined();
    expect(ctx?.relationship).toBe("DECLINED_DELEGATE");
    expect(ctx?.canViewTask).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 8: A revokes B. B denied. C denied. D denied.
  // --------------------------------------------------------------------------
  it("Scenario 8: A revokes B. Entire subtree (B, C, D) denied", async () => {
    // A -> B is revoked
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "revoked",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: new Date(),
    });
    // Even if C and D rows in store were still marked active before cascade,
    // their ancestor B is revoked!
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-cd", {
      id: "del-cd",
      taskId: TASK_ID,
      parentDelegationId: "del-bc",
      delegatedByOrgId: ORG_C,
      delegatedToOrgId: ORG_D,
      delegatedByUserId: USER_C,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctxB = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B);
    expect(ctxB?.canViewTask).toBe(false);
    expect(ctxB?.relationship).toBe("REVOKED_DELEGATE");

    const ctxC = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C);
    expect(ctxC?.canViewTask).toBe(false);
    expect(ctxC?.relationship).toBe("REVOKED_DELEGATE");

    const ctxD = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_D);
    expect(ctxD?.canViewTask).toBe(false);
    expect(ctxD?.relationship).toBe("REVOKED_DELEGATE");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 9: B revokes C. B allowed. C denied. D denied.
  // --------------------------------------------------------------------------
  it("Scenario 9: B revokes C. B allowed. C denied. D denied", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "revoked",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: new Date(),
    });
    testDb.delegationsStore.set("del-cd", {
      id: "del-cd",
      taskId: TASK_ID,
      parentDelegationId: "del-bc",
      delegatedByOrgId: ORG_C,
      delegatedToOrgId: ORG_D,
      delegatedByUserId: USER_C,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctxB = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B);
    expect(ctxB?.canViewTask).toBe(true);

    const ctxC = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C);
    expect(ctxC?.canViewTask).toBe(false);

    const ctxD = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_D);
    expect(ctxD?.canViewTask).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 10: A -> B and A -> E exist. B cannot see E. E cannot see B.
  // --------------------------------------------------------------------------
  it("Scenario 10: Sibling isolation. B cannot see E. E cannot see B", async () => {
    const delAB: TaskDelegationNode = {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    };
    const delAE: TaskDelegationNode = {
      id: "del-ae",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_E,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    };
    testDb.delegationsStore.set(delAB.id, delAB);
    testDb.delegationsStore.set(delAE.id, delAE);

    const ctxB = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B))!;
    const visibleToB = filterDelegationsForRelationship([delAB, delAE], ctxB);
    expect(visibleToB.map((d) => d.id)).toContain("del-ab");
    expect(visibleToB.map((d) => d.id)).not.toContain("del-ae"); // E is hidden from B!

    const ctxE = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_E))!;
    const visibleToE = filterDelegationsForRelationship([delAB, delAE], ctxE);
    expect(visibleToE.map((d) => d.id)).toContain("del-ae");
    expect(visibleToE.map((d) => d.id)).not.toContain("del-ab"); // B is hidden from E!
  });

  // --------------------------------------------------------------------------
  // SCENARIO 11: A -> B -> C. C cannot discover A's other branches.
  // --------------------------------------------------------------------------
  it("Scenario 11: A -> B -> C. C cannot discover A's other branches (A -> E)", async () => {
    const delAB: TaskDelegationNode = {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    };
    const delAE: TaskDelegationNode = {
      id: "del-ae",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_E,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    };
    const delBC: TaskDelegationNode = {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    };
    testDb.delegationsStore.set(delAB.id, delAB);
    testDb.delegationsStore.set(delAE.id, delAE);
    testDb.delegationsStore.set(delBC.id, delBC);

    const ctxC = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C))!;
    const visibleToC = filterDelegationsForRelationship([delAB, delAE, delBC], ctxC);
    // C only sees incoming delBC
    expect(visibleToC.map((d) => d.id)).toEqual(["del-bc"]);
    expect(visibleToC.map((d) => d.id)).not.toContain("del-ae");
  });

  // --------------------------------------------------------------------------
  // SCENARIO 12: C cannot discover A's customer identity
  // --------------------------------------------------------------------------
  it("Scenario 12: C cannot discover A's customer identity (masked)", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctxC = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C))!;
    expect(ctxC.canViewCustomer).toBe(false);

    const rawCustomers = [
      { id: "cust-1", customerName: "Apple Enterprise", companyName: "Apple Inc." },
    ];
    const filteredCustomers = filterCustomersForRelationship(rawCustomers, ctxC);
    expect(filteredCustomers).toEqual([]);

    const rawTask = testDb.tasksStore.get(TASK_ID)!;
    const sanitizedTask = sanitizeTaskForCaller(rawTask, ctxC);
    expect(sanitizedTask.customerName).toBeNull();
    expect(sanitizedTask.customers).toEqual([]);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 13: B cannot enumerate A's internal users
  // --------------------------------------------------------------------------
  it("Scenario 13: B cannot enumerate A's internal users", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const allAssignees: TaskAssigneeLite[] = [
      { userId: USER_A, sourceOrgId: ORG_A, delegationId: null },
      { userId: USER_B, sourceOrgId: ORG_B, delegationId: "del-ab" },
      { userId: USER_B2, sourceOrgId: ORG_B, delegationId: "del-ab" },
    ];

    const ctxB = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B))!;
    const visibleAssignees = filterAssigneesForRelationship(allAssignees, ctxB);

    expect(visibleAssignees.map((a) => a.userId)).toContain(USER_B);
    expect(visibleAssignees.map((a) => a.userId)).toContain(USER_B2);
    expect(visibleAssignees.map((a) => a.userId)).not.toContain(USER_A); // A is hidden from B!
  });

  // --------------------------------------------------------------------------
  // SCENARIO 14: C cannot enumerate B's internal users
  // --------------------------------------------------------------------------
  it("Scenario 14: C cannot enumerate B's internal users", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const allAssignees: TaskAssigneeLite[] = [
      { userId: USER_A, sourceOrgId: ORG_A, delegationId: null },
      { userId: USER_B, sourceOrgId: ORG_B, delegationId: "del-ab" },
      { userId: USER_C, sourceOrgId: ORG_C, delegationId: "del-bc" },
    ];

    const ctxC = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C))!;
    const visibleAssignees = filterAssigneesForRelationship(allAssignees, ctxC);

    expect(visibleAssignees.map((a) => a.userId)).toEqual([USER_C]);
    expect(visibleAssignees.map((a) => a.userId)).not.toContain(USER_B); // B is hidden from C!
    expect(visibleAssignees.map((a) => a.userId)).not.toContain(USER_A); // A is hidden from C!
  });

  // --------------------------------------------------------------------------
  // SCENARIO 15: Caller supplies another organization's delegation_id. Denied.
  // --------------------------------------------------------------------------
  it("Scenario 15: Caller supplies another organization's delegation_id in assignment. Filtered/Denied", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const ctxB = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B))!;

    // Malicious caller tries to claim del-foreign
    const forgedAssignee: TaskAssigneeLite = {
      userId: USER_B,
      sourceOrgId: ORG_A,
      delegationId: "del-foreign-org",
    };

    const result = filterAssigneesForRelationship([forgedAssignee], ctxB);
    expect(result).toHaveLength(0); // Forged delegationId rejected
  });

  // --------------------------------------------------------------------------
  // SCENARIO 16: Caller supplies another organization's organization_id. Denied.
  // --------------------------------------------------------------------------
  it("Scenario 16: Caller supplies another organization's organization_id. Denied", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    // Caller USER_B supplies ORG_A as callerOrgId in body
    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B);
    // Server independently derives callerOrgId from authenticated membership!
    expect(ctx?.callerOrgId).not.toBe(ORG_A);
    expect(ctx?.callerOrgId).toBe(ORG_B);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 17: Caller knows taskId but has no relationship. Request denied.
  // --------------------------------------------------------------------------
  it("Scenario 17: Caller knows taskId but has no relationship. Request denied", async () => {
    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_X);
    expect(ctx?.canViewTask).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 18: Caller knows attachmentId but has no task access. Request denied.
  // --------------------------------------------------------------------------
  it("Scenario 18: Caller knows attachmentId but has no task access. Request denied", async () => {
    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_X);
    expect(ctx?.canAccessAttachments).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 19: Caller knows comment/conversation ID but has no relationship. Denied.
  // --------------------------------------------------------------------------
  it("Scenario 19: Caller knows comment ID but has no relationship access. Denied", async () => {
    const ctx = await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_X);
    expect(ctx?.canComment).toBe(false);
  });

  // --------------------------------------------------------------------------
  // SCENARIO 20: Multiple internal assignees in B. B sees B's assignees; C cannot see B's assignees.
  // --------------------------------------------------------------------------
  it("Scenario 20: Multiple internal assignees exist in B. B sees B's assignees; C cannot see B's assignees", async () => {
    testDb.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });
    testDb.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_ID,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      revokedAt: null,
    });

    const allAssignees: TaskAssigneeLite[] = [
      { userId: USER_A, delegationId: null, sourceOrgId: ORG_A },
      { userId: USER_B, delegationId: "del-ab", sourceOrgId: ORG_B },
      { userId: USER_B2, delegationId: "del-ab", sourceOrgId: ORG_B },
      { userId: USER_C, delegationId: "del-bc", sourceOrgId: ORG_C },
    ];

    const ctxB = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B))!;
    const visibleToB = filterAssigneesForRelationship(allAssignees, ctxB);
    expect(visibleToB.map((a) => a.userId)).toEqual([USER_B, USER_B2]);

    const ctxC = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_C))!;
    const visibleToC = filterAssigneesForRelationship(allAssignees, ctxC);
    expect(visibleToC.map((a) => a.userId)).toEqual([USER_C]);
    expect(visibleToC.map((a) => a.userId)).not.toContain(USER_B);
    expect(visibleToC.map((a) => a.userId)).not.toContain(USER_B2);
  });

  // --------------------------------------------------------------------------
  // IDOR & HORIZONTAL PRIVILEGE ESCALATION
  // --------------------------------------------------------------------------
  describe("IDOR & Horizontal Privilege Escalation Protection", () => {
    it("Delegated collaborator cannot modify task ownership, title, or customer assignments", async () => {
      testDb.delegationsStore.set("del-ab", {
        id: "del-ab",
        taskId: TASK_ID,
        parentDelegationId: null,
        delegatedByOrgId: ORG_A,
        delegatedToOrgId: ORG_B,
        delegatedByUserId: USER_A,
        status: "active",
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        revokedAt: null,
      });

      const ctxB = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_B))!;

      // 1. Trying to change title -> forbidden
      const titleRes = validateCollaboratorTaskMutation({ title: "Hacked Title" }, ctxB);
      expect(titleRes.valid).toBe(false);
      expect(titleRes.forbiddenField).toBe("title");

      // 2. Trying to reassign customer -> forbidden
      const custRes = validateCollaboratorTaskMutation({ customerIds: ["cust-other"] }, ctxB);
      expect(custRes.valid).toBe(false);
      expect(custRes.forbiddenField).toBe("customerIds");

      // 3. Trying to relocate board -> forbidden
      const boardRes = validateCollaboratorTaskMutation({ boardId: "board-other" }, ctxB);
      expect(boardRes.valid).toBe(false);
      expect(boardRes.forbiddenField).toBe("boardId");

      // 4. Updating column / worklogs -> allowed
      const colRes = validateCollaboratorTaskMutation({ columnId: "col-in-progress" }, ctxB);
      expect(colRes.valid).toBe(true);
    });

    it("Task owner can modify all fields", async () => {
      const ctxA = (await getTaskRelationshipContext(testDb.mockDb, TASK_ID, USER_A))!;
      const res = validateCollaboratorTaskMutation(
        { title: "New Title", customerIds: ["cust-1"], columnId: "col-2" },
        ctxA
      );
      expect(res.valid).toBe(true);
    });
  });
});
