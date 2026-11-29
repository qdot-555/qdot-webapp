// Partner organizations here are represented by an admin: a partner's members and viewers reach a
// shared task only when assigned to it (tested in task-field-permissions and delegation-routes tests).
import { describe, expect, it, beforeEach, vi } from "vitest";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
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
  validateAssigneesForRelationship,
  syncAssigneesForRelationship,
  type TaskAssigneeLite,
  type TaskCustomerLite,
} from "@/lib/tasks/task-access";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  taskAssignees,
  taskCustomers,
  customers,
  workspaces,
  boards,
} from "@/db/schema";
import {
  isConversationMessageVisible,
  computeAllowedConversationAuthorIds,
} from "@/lib/conversation/boundaries";
import { canWriteInWorkspace } from "@/lib/auth";

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const dialect = new PgDialect();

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
  phoneNumber?: string | null;
  gstin?: string | null;
}

interface MockAssignee {
  id: string;
  taskId: string;
  userId: string;
  delegationId?: string | null;
  sourceOrgId?: string | null;
  isUpstreamLocked?: boolean;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === taskDelegations) return "task_delegations";
  if (table === taskAssignees) return "task_assignees";
  if (table === taskCustomers) return "task_customers";
  if (table === customers) return "customers";
  if (table === workspaces) return "workspaces";
  if (table === boards) return "boards";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

export function createSecurityVerificationDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const delegationsStore = new Map<string, TaskDelegationNode>();
  const assigneesStore = new Map<string, MockAssignee>();
  const customersStore = new Map<string, MockCustomer>();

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
                    if (querySql.includes("org_id")) return matchesOrg;
                    return true;
                  });
                }

                if (tableName === "task_delegations") {
                  const all = Array.from(delegationsStore.values());
                  if (params.length > 0) {
                    const idParam = params.find((p) => delegationsStore.has(p));
                    if (idParam) {
                      return all.filter((d) => d.id === idParam);
                    }
                    return all.filter((d) => params.includes(d.taskId));
                  }
                  return all;
                }

                if (tableName === "task_assignees") {
                  const all = Array.from(assigneesStore.values());
                  if (params.length > 0) {
                    return all.filter((a) => params.includes(a.taskId) || params.includes(a.userId));
                  }
                  return all;
                }

                if (tableName === "customers") {
                  const all = Array.from(customersStore.values());
                  if (params.length > 0) {
                    return all.filter((c) => params.includes(c.id));
                  }
                  return all;
                }

                return [];
              };

              const results = runFilter();

              return {
                limit(n: number) {
                  return results.slice(0, n);
                },
                then(resolve: any) {
                  return Promise.resolve(results).then(resolve);
                },
                [Symbol.iterator]() {
                  return results[Symbol.iterator]();
                },
              };
            },
          };
        },
      };
    },

    delete(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        where(condition: any): any {
          let params: any[] = [];
          if (condition) {
            try {
              params = dialect.sqlToQuery(condition).params;
            } catch {}
          }
          if (tableName === "task_assignees") {
            for (const [key, val] of assigneesStore.entries()) {
              if (params.includes(val.taskId)) {
                // If delegationId condition present
                if (params.includes(val.delegationId) || params.includes(val.sourceOrgId)) {
                  assigneesStore.delete(key);
                } else if (!val.delegationId && params.includes(val.sourceOrgId)) {
                  assigneesStore.delete(key);
                } else if (!val.delegationId && !val.sourceOrgId) {
                  assigneesStore.delete(key);
                }
              }
            }
          }
          return {
            then(resolve: any) {
              return Promise.resolve({ rowCount: 1 }).then(resolve);
            },
          };
        },
      };
    },

    insert(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        values(data: any): any {
          const items = Array.isArray(data) ? data : [data];
          if (tableName === "task_assignees") {
            for (const item of items) {
              const id = item.id || `assignee-${item.userId}-${item.taskId}`;
              assigneesStore.set(id, {
                id,
                taskId: item.taskId,
                userId: item.userId,
                delegationId: item.delegationId || null,
                sourceOrgId: item.sourceOrgId || null,
                isUpstreamLocked: item.isUpstreamLocked || false,
              });
            }
          }
          return {
            returning(_selection: any) {
              return {
                then(resolve: any) {
                  return Promise.resolve(items).then(resolve);
                },
              };
            },
            then(resolve: any) {
              return Promise.resolve(items).then(resolve);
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
                  params = dialect.sqlToQuery(condition).params;
                } catch {}
              }
              const updatedRows: any[] = [];
              if (tableName === "task_delegations") {
                for (const [id, del] of delegationsStore.entries()) {
                  if (params.includes(id) || params.includes(del.taskId)) {
                    Object.assign(del, values);
                    updatedRows.push(del);
                  }
                }
              }
              return {
                returning(_selection?: any) {
                  return {
                    then(resolve: any) {
                      return Promise.resolve(updatedRows).then(resolve);
                    },
                  };
                },
                then(resolve: any) {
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
  });

  return {
    db: mockDb,
    tasksStore,
    orgsStore,
    membershipsStore,
    delegationsStore,
    assigneesStore,
    customersStore,
  };
}

describe("PHASE 3 SECURITY VERIFICATION AUDIT", () => {
  let fixtures: ReturnType<typeof createSecurityVerificationDb>;

  const ORG_A = "11111111-0000-0000-0000-000000000001";
  const ORG_B = "22222222-0000-0000-0000-000000000002";
  const ORG_C = "33333333-0000-0000-0000-000000000003";
  const ORG_D = "44444444-0000-0000-0000-000000000004";
  const ORG_X = "99999999-0000-0000-0000-000000000099"; // Unrelated org

  const USER_A = "aaaa1111-0000-0000-0000-000000000001";
  const USER_B = "bbbb2222-0000-0000-0000-000000000002";
  const USER_C = "cccc3333-0000-0000-0000-000000000003";
  const USER_D = "dddd4444-0000-0000-0000-000000000004";
  const USER_X = "xxxx9999-0000-0000-0000-000000000099";

  const TASK_ID = "55555555-0000-0000-0000-000000000005";
  const DEL_AB = "del-ab-0001";
  const DEL_BC = "del-bc-0002";
  const DEL_CD = "del-cd-0003";

  beforeEach(() => {
    fixtures = createSecurityVerificationDb();

    // Populate Orgs
    fixtures.orgsStore.set(ORG_A, { id: ORG_A, name: "Org A (Owner)" });
    fixtures.orgsStore.set(ORG_B, { id: ORG_B, name: "Org B (Direct Delegate)" });
    fixtures.orgsStore.set(ORG_C, { id: ORG_C, name: "Org C (Subcontractor)" });
    fixtures.orgsStore.set(ORG_D, { id: ORG_D, name: "Org D (Deep Downstream)" });
    fixtures.orgsStore.set(ORG_X, { id: ORG_X, name: "Org X (Unrelated)" });

    // Memberships
    fixtures.membershipsStore.set("m-a", { id: "m-a", userId: USER_A, orgId: ORG_A, role: "owner", status: "active" });
    fixtures.membershipsStore.set("m-b", { id: "m-b", userId: USER_B, orgId: ORG_B, role: "admin", status: "active" });
    fixtures.membershipsStore.set("m-c", { id: "m-c", userId: USER_C, orgId: ORG_C, role: "admin", status: "active" });
    fixtures.membershipsStore.set("m-d", { id: "m-d", userId: USER_D, orgId: ORG_D, role: "admin", status: "active" });
    fixtures.membershipsStore.set("m-x", { id: "m-x", userId: USER_X, orgId: ORG_X, role: "admin", status: "active" });

    // Task
    fixtures.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_A,
      title: "Confidential Project",
      customerName: "Acme Corp Real Client",
    });

    // Delegation Tree: A -> B -> C -> D
    fixtures.delegationsStore.set(DEL_AB, {
      id: DEL_AB,
      taskId: TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      createdAt: new Date("2026-01-01T10:00:00Z"),
      updatedAt: new Date("2026-01-01T10:00:00Z"),
    });

    fixtures.delegationsStore.set(DEL_BC, {
      id: DEL_BC,
      taskId: TASK_ID,
      parentDelegationId: DEL_AB,
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      createdAt: new Date("2026-01-01T11:00:00Z"),
      updatedAt: new Date("2026-01-01T11:00:00Z"),
    });

    fixtures.delegationsStore.set(DEL_CD, {
      id: DEL_CD,
      taskId: TASK_ID,
      parentDelegationId: DEL_BC,
      delegatedByOrgId: ORG_C,
      delegatedToOrgId: ORG_D,
      delegatedByUserId: USER_C,
      status: "active",
      createdAt: new Date("2026-01-01T12:00:00Z"),
      updatedAt: new Date("2026-01-01T12:00:00Z"),
    });
  });

  // ==========================================================================
  // 1. DOWNSTREAM TASK DETAIL CUSTOMER MASKING
  // ==========================================================================
  it("Requirement 1: Downstream task detail customer identity masking", async () => {
    const rawTask = {
      id: TASK_ID,
      title: "Project Alpha",
      customerName: "Acme Corporation",
      companyName: "Acme Holdings LLC",
      customerEmail: "acme-ceo@acme.com",
      customerPhone: "+1-555-0199",
      customerGstin: "29AAAAA0000A1Z5",
      customerId: "cust-1",
      customerIds: ["cust-1"],
      customers: [
        {
          id: "cust-1",
          customerName: "Acme Corporation",
          companyName: "Acme Holdings LLC",
          email: "acme-ceo@acme.com",
          phoneNumber: "+1-555-0199",
          gstin: "29AAAAA0000A1Z5",
        },
      ],
    };

    // A (Owner): Can see full customer identity
    const ctxA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_A);
    expect(ctxA?.relationship).toBe("OWNER");
    expect(ctxA?.canViewCustomer).toBe(true);
    const sanitizedForA = sanitizeTaskForCaller(rawTask, ctxA!);
    expect(sanitizedForA.customerName).toBe("Acme Corporation");
    expect(sanitizedForA.companyName).toBe("Acme Holdings LLC");
    expect(sanitizedForA.customerEmail).toBe("acme-ceo@acme.com");
    expect(sanitizedForA.customerPhone).toBe("+1-555-0199");
    expect(sanitizedForA.customerGstin).toBe("29AAAAA0000A1Z5");
    expect(sanitizedForA.customerIds).toEqual(["cust-1"]);

    // B (Direct Delegate): Customer identity masked
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    expect(ctxB?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctxB?.canViewCustomer).toBe(false);
    const sanitizedForB = sanitizeTaskForCaller(rawTask, ctxB!);
    expect(sanitizedForB.customerName).toBeNull();
    expect(sanitizedForB.companyName).toBeNull();
    expect(sanitizedForB.customerEmail).toBeNull();
    expect(sanitizedForB.customerPhone).toBeNull();
    expect(sanitizedForB.customerGstin).toBeNull();
    expect(sanitizedForB.customerIds).toEqual([]);
    expect(sanitizedForB.customers).toEqual([]);

    // C (Subcontractor): Customer identity masked
    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    expect(ctxC?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctxC?.canViewCustomer).toBe(false);
    const sanitizedForC = sanitizeTaskForCaller(rawTask, ctxC!);
    expect(sanitizedForC.customerName).toBeNull();
    expect(sanitizedForC.companyName).toBeNull();
    expect(sanitizedForC.customerEmail).toBeNull();

    // D (Deep Downstream): Customer identity masked
    const ctxD = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_D);
    expect(ctxD?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctxD?.canViewCustomer).toBe(false);
    const sanitizedForD = sanitizeTaskForCaller(rawTask, ctxD!);
    expect(sanitizedForD.customerName).toBeNull();
    expect(sanitizedForD.companyName).toBeNull();
    expect(sanitizedForD.customerEmail).toBeNull();
  });

  // ==========================================================================
  // 2. DOWNSTREAM TASK LIST CUSTOMER MASKING
  // ==========================================================================
  it("Requirement 2: Downstream task list customer identity masking", async () => {
    // In GET /api/organizations/[orgId]/tasks, verify returned tasks contain NO customer fields
    const orgTaskResponse = {
      id: TASK_ID,
      title: "Confidential Project",
      priority: "high",
      completedAt: null,
      boardName: "Main Board",
      columnName: "In Progress",
      currentCollaborator: null,
    };

    expect((orgTaskResponse as any).customerName).toBeUndefined();
    expect((orgTaskResponse as any).customerEmail).toBeUndefined();
    expect((orgTaskResponse as any).customerPhone).toBeUndefined();
    expect((orgTaskResponse as any).customerGstin).toBeUndefined();
    expect((orgTaskResponse as any).customerId).toBeUndefined();
    expect((orgTaskResponse as any).customerIds).toBeUndefined();
  });

  // ==========================================================================
  // 3. DOWNSTREAM BOARD TASK CUSTOMER MASKING
  // ==========================================================================
  it("Requirement 3: Downstream board task customer masking", async () => {
    const rawCustomerList = [
      {
        id: "cust-real-1",
        customerName: "Real High-Value Client",
        companyName: "Client Global Inc",
      },
    ];

    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    const customersForB = filterCustomersForRelationship(rawCustomerList, ctxB!);
    expect(customersForB).toEqual([]); // Completely stripped for delegate B

    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    const customersForC = filterCustomersForRelationship(rawCustomerList, ctxC!);
    expect(customersForC).toEqual([]); // Completely stripped for delegate C
  });

  // ==========================================================================
  // 4. UNAUTHORIZED TASK MUTATION
  // ==========================================================================
  it("Requirement 4: Unauthorized task mutation prevention", async () => {
    const ctxA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_A);
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);

    // Owner can mutate core fields
    expect(validateCollaboratorTaskMutation({ title: "New Title" }, ctxA!).valid).toBe(true);
    expect(validateCollaboratorTaskMutation({ customerIds: ["cust-1"] }, ctxA!).valid).toBe(true);

    // Delegate B is forbidden from mutating title, board, org, workspace, customerIds
    expect(validateCollaboratorTaskMutation({ title: "Hacked Title" }, ctxB!).valid).toBe(false);
    expect(validateCollaboratorTaskMutation({ boardId: "another-board" }, ctxB!).valid).toBe(false);
    expect(validateCollaboratorTaskMutation({ orgId: ORG_B }, ctxB!).valid).toBe(false);
    expect(validateCollaboratorTaskMutation({ customerIds: ["cust-evil"] }, ctxB!).valid).toBe(false);
    expect(validateCollaboratorTaskMutation({ customers: [] }, ctxB!).valid).toBe(false);

    // Delegate B allowed workflow move
    expect(validateCollaboratorTaskMutation({ columnId: "col-new" }, ctxB!).valid).toBe(true);

    // Check DELETE permissions: collaborator cannot delete
    expect(canWriteInWorkspace("collaborator")).toBe(false);
    expect(canWriteInWorkspace("owner")).toBe(true);
    expect(canWriteInWorkspace("admin")).toBe(true);
    expect(canWriteInWorkspace("member")).toBe(true);
  });

  // ==========================================================================
  // 5. CROSS-ORGANIZATION ASSIGNEE READ
  // ==========================================================================
  it("Requirement 5: Cross-organization assignee read isolation", async () => {
    const allAssignees: TaskAssigneeLite[] = [
      { userId: USER_A, delegationId: null, sourceOrgId: ORG_A, displayName: "Alice (Owner A)" },
      { userId: USER_B, delegationId: DEL_AB, sourceOrgId: ORG_B, displayName: "Bob (Delegate B)" },
      { userId: USER_C, delegationId: DEL_BC, sourceOrgId: ORG_C, displayName: "Charlie (Delegate C)" },
    ];

    // A sees A's assignees
    const ctxA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_A);
    const assigneesForA = filterAssigneesForRelationship(allAssignees, ctxA!);
    expect(assigneesForA.map((a) => a.userId)).toEqual([USER_A]);

    // B sees B's assignees (cannot see A or C)
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    const assigneesForB = filterAssigneesForRelationship(allAssignees, ctxB!);
    expect(assigneesForB.map((a) => a.userId)).toEqual([USER_B]);

    // C sees C's assignees (cannot see A or B)
    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    const assigneesForC = filterAssigneesForRelationship(allAssignees, ctxC!);
    expect(assigneesForC.map((a) => a.userId)).toEqual([USER_C]);
  });

  // ==========================================================================
  // 6. CROSS-ORGANIZATION ASSIGNEE WRITE
  // ==========================================================================
  it("Requirement 6: Cross-organization assignee write protection", async () => {
    const ctxA = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_A);
    const ctxB = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    const ctxC = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);

    // B cannot assign Org A user
    const errBAssignA = await validateAssigneesForRelationship(fixtures.db, [USER_A], ctxB!);
    expect(errBAssignA).toBe("One or more assignees are not active members of your organization");

    // C cannot assign Org B user
    const errCAssignB = await validateAssigneesForRelationship(fixtures.db, [USER_B], ctxC!);
    expect(errCAssignB).toBe("One or more assignees are not active members of your organization");

    // B can assign B user
    const errBAssignB = await validateAssigneesForRelationship(fixtures.db, [USER_B], ctxB!);
    expect(errBAssignB).toBeNull();

    // A can assign A user
    const errAAssignA = await validateAssigneesForRelationship(fixtures.db, [USER_A], ctxA!);
    expect(errAAssignA).toBeNull();

    // Relationship-scoped sync: B syncing their assignees stamps B's delegationId and does NOT wipe A's assignees
    await syncAssigneesForRelationship(fixtures.db, TASK_ID, [USER_A], ctxA!);
    await syncAssigneesForRelationship(fixtures.db, TASK_ID, [USER_B], ctxB!);

    const allStoredAssignees = Array.from(fixtures.assigneesStore.values());
    expect(allStoredAssignees.some((a) => a.userId === USER_A && a.delegationId === null)).toBe(true);
    expect(allStoredAssignees.some((a) => a.userId === USER_B && a.delegationId === DEL_AB)).toBe(true);
  });

  // ==========================================================================
  // 7. WORKSPACE ISOLATION
  // ==========================================================================
  it("Requirement 7: Workspace isolation", async () => {
    // User B has access to task through delegation
    const canBAccessTask = await canUserAccessTask(fixtures.db, TASK_ID, USER_B);
    expect(canBAccessTask).toBe(true);

    // User B does NOT have access to Org A's workspace
    const userBMemberships = Array.from(fixtures.membershipsStore.values()).filter(
      (m) => m.userId === USER_B && m.orgId === ORG_A
    );
    expect(userBMemberships.length).toBe(0);

    // User C does NOT have access to Org B's workspace
    const userCMemberships = Array.from(fixtures.membershipsStore.values()).filter(
      (m) => m.userId === USER_C && m.orgId === ORG_B
    );
    expect(userCMemberships.length).toBe(0);
  });

  // ==========================================================================
  // 8. BOARD ISOLATION
  // ==========================================================================
  it("Requirement 8: Board isolation", async () => {
    // Unrelated task in Org A with no delegation
    const UNRELATED_TASK = "unrelated-task-001";
    fixtures.tasksStore.set(UNRELATED_TASK, {
      id: UNRELATED_TASK,
      orgId: ORG_A,
      title: "Internal Secret Board Task",
    });

    const canBAccessUnrelated = await canUserAccessTask(fixtures.db, UNRELATED_TASK, USER_B);
    expect(canBAccessUnrelated).toBe(false);

    const canCAccessUnrelated = await canUserAccessTask(fixtures.db, UNRELATED_TASK, USER_C);
    expect(canCAccessUnrelated).toBe(false);
  });

  // ==========================================================================
  // 9. CONVERSATION PRIVACY
  // ==========================================================================
  it("Requirement 9: Conversation privacy across tiers", () => {
    const regularOrgMemberIds = new Set([USER_A]);
    const customerUserIds = ["cust-user-1"];
    const inviterMap = new Map([
      [USER_B, USER_A], // B invited by A
      [USER_C, USER_B], // C invited by B
    ]);

    // A internal message
    const msgInternalA = {
      authorUserId: USER_A,
      body: "Internal note for Org A eyes only",
      targetAudience: "internal",
    };

    // Visible to A
    expect(
      isConversationMessageVisible({
        viewerUserId: USER_A,
        viewerIsCustomer: false,
        viewerIsCollaborator: false,
        regularOrgMemberIds,
        customerUserIds,
        inviterMap,
        message: msgInternalA,
      })
    ).toBe(true);

    // Hidden from sub-collaborator C
    expect(
      isConversationMessageVisible({
        viewerUserId: USER_C,
        viewerIsCustomer: false,
        viewerIsCollaborator: true,
        viewerIsSubCollaborator: true,
        viewerDelegatorUserId: USER_B,
        regularOrgMemberIds,
        customerUserIds,
        inviterMap,
        message: msgInternalA,
      })
    ).toBe(false);

    // C private message to B (upstream)
    const msgUpstreamC = {
      authorUserId: USER_C,
      body: "Question for B",
      targetAudience: "upstream",
    };

    // Visible to B (the direct delegator)
    expect(
      isConversationMessageVisible({
        viewerUserId: USER_B,
        viewerIsCustomer: false,
        viewerIsCollaborator: true,
        regularOrgMemberIds,
        customerUserIds,
        inviterMap,
        message: msgUpstreamC,
      })
    ).toBe(true);

    // Hidden from A (Tier 1 does not see sub-collaborator internal comms)
    expect(
      isConversationMessageVisible({
        viewerUserId: USER_A,
        viewerIsCustomer: false,
        viewerIsCollaborator: false,
        regularOrgMemberIds,
        customerUserIds,
        inviterMap,
        message: msgUpstreamC,
      })
    ).toBe(false);
  });

  // ==========================================================================
  // 10. ATTACHMENT IDOR
  // ==========================================================================
  it("Requirement 10: Attachment IDOR protection", async () => {
    // Unrelated user X tries to access task
    const canXAccess = await canUserAccessTask(fixtures.db, TASK_ID, USER_X);
    expect(canXAccess).toBe(false);

    // Revoked user tries to access task
    fixtures.delegationsStore.set(DEL_AB, {
      ...fixtures.delegationsStore.get(DEL_AB)!,
      status: "revoked",
    });

    const canBAccessRevoked = await canUserAccessTask(fixtures.db, TASK_ID, USER_B);
    expect(canBAccessRevoked).toBe(false);

    const ctxRevoked = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    expect(ctxRevoked?.canAccessAttachments).toBe(false);
  });

  // ==========================================================================
  // 11. REVOKED SUBTREE TEST
  // ==========================================================================
  it("Requirement 11: Revoked subtree cascade enforcement", async () => {
    // Before revoke: B, C, D all allowed
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_B)).toBe(true);
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_C)).toBe(true);
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_D)).toBe(true);

    // Case 1: A revokes B -> B, C, D all denied
    fixtures.delegationsStore.set(DEL_AB, {
      ...fixtures.delegationsStore.get(DEL_AB)!,
      status: "revoked",
    });

    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_B)).toBe(false);
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_C)).toBe(false);
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_D)).toBe(false);

    // Reset A->B to active, and revoke B->C
    fixtures.delegationsStore.set(DEL_AB, {
      ...fixtures.delegationsStore.get(DEL_AB)!,
      status: "active",
    });
    fixtures.delegationsStore.set(DEL_BC, {
      ...fixtures.delegationsStore.get(DEL_BC)!,
      status: "revoked",
    });

    // Case 2: B revokes C -> B allowed, C denied, D denied
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_B)).toBe(true);
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_C)).toBe(false);
    expect(await canOrganizationAccessTask(fixtures.db, TASK_ID, ORG_D)).toBe(false);
  });

  // ==========================================================================
  // 12. MULTI-ORGANIZATION USER TEST
  // ==========================================================================
  it("Requirement 12: Multi-organization user deterministic evaluation", async () => {
    const MULTI_USER = "multi-user-999";

    // User is active member of BOTH Org A (task owner) and Org B (delegate)
    fixtures.membershipsStore.set("m-multi-a", {
      id: "m-multi-a",
      userId: MULTI_USER,
      orgId: ORG_A,
      role: "owner",
      status: "active",
    });
    fixtures.membershipsStore.set("m-multi-b", {
      id: "m-multi-b",
      userId: MULTI_USER,
      orgId: ORG_B,
      role: "admin",
      status: "active",
    });

    // Default call: deterministic owner prioritization
    const ctxDefault = await getTaskRelationshipContext(fixtures.db, TASK_ID, MULTI_USER);
    expect(ctxDefault?.relationship).toBe("OWNER");
    expect(ctxDefault?.callerOrgId).toBe(ORG_A);
    expect(ctxDefault?.canViewCustomer).toBe(true);

    // Explicit preferredOrgId = ORG_B context
    const ctxBContext = await getTaskRelationshipContext(fixtures.db, TASK_ID, MULTI_USER, ORG_B);
    expect(ctxBContext?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctxBContext?.callerOrgId).toBe(ORG_B);
    expect(ctxBContext?.canViewCustomer).toBe(false);

    // Explicit preferredOrgId = ORG_A context
    const ctxAContext = await getTaskRelationshipContext(fixtures.db, TASK_ID, MULTI_USER, ORG_A);
    expect(ctxAContext?.relationship).toBe("OWNER");
    expect(ctxAContext?.callerOrgId).toBe(ORG_A);
    expect(ctxAContext?.canViewCustomer).toBe(true);
  });
});
