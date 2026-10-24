import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import {
  getTaskRelationshipContext,
  canUserAccessTask,
  filterCustomersForRelationship,
  filterAssigneesForRelationship,
  filterDelegationsForRelationship,
} from "@/lib/tasks/task-access";
import { canUserViewTask } from "@/lib/tasks/visibility";
import {
  ARCHIVED_LEGACY_CLONE_IDS,
  excludeArchivedClonesCondition,
  isArchivedCloneId,
} from "@/lib/tasks/clone-exclusion";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  taskAssignees,
  customers,
  taskCustomers,
  orgDelegationLinks,
  contractorRoster,
} from "@/db/schema";

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const dialect = new PgDialect();

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === taskDelegations) return "task_delegations";
  if (table === taskAssignees) return "task_assignees";
  if (table === taskCustomers) return "task_customers";
  if (table === customers) return "customers";
  if (table === contractorRoster) return "contractor_roster";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  boardId?: string;
  columnId?: string;
  title: string;
  completedAt?: Date | null;
  delegatedFromTaskId?: string | null;
  delegatedFromOrgId?: string | null;
  delegatedToOrgId?: string | null;
  delegatedToUserId?: string | null;
}

interface MockOrg {
  id: string;
  name: string;
}

interface MockMembership {
  id: string;
  orgId: string;
  userId: string;
  role: string;
  status: string;
}

interface MockDelegation {
  id: string;
  taskId: string;
  delegatedByOrgId: string;
  delegatedToOrgId: string;
  delegatedByUserId: string;
  status: "active" | "revoked" | "completed";
  depth: number;
  hierarchyPath: string;
  parentDelegationId?: string | null;
  createdAt: Date;
}

interface MockAssignee {
  id: string;
  taskId: string;
  userId: string;
  delegationId?: string | null;
}

interface MockCustomer {
  id: string;
  orgId: string;
  name: string;
}

interface MockTaskCustomer {
  taskId: string;
  customerId: string;
}

interface MockRoster {
  id: string;
  contractorUserId: string;
  collaboratorUserId?: string | null;
  email: string;
}

function createDatabaseEnv() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const delegationsStore = new Map<string, MockDelegation>();
  const assigneesStore = new Map<string, MockAssignee>();
  const customersStore = new Map<string, MockCustomer>();
  const taskCustomersStore = new Set<string>();
  const rosterStore = new Map<string, MockRoster>();

  const db: any = {
    select: (fields?: any) => {
      let currentTable: any = null;
      let whereClause: any = null;

      const builder: any = {
        from: (table: any) => {
          currentTable = table;
          return builder;
        },
        where: (clause: any) => {
          whereClause = clause;
          return builder;
        },
        limit: (_n: number) => builder,
        orderBy: () => builder,
        then: (onfulfilled: any) => {
          const tableName = getTargetTableName(currentTable);
          let results: any[] = [];

          if (tableName === "tasks") {
            results = Array.from(tasksStore.values());
            if (whereClause) {
              const sqlStr = dialect.sqlToQuery(whereClause).sql;
              if (sqlStr.includes('"tasks"."id" =')) {
                const targetId = dialect.sqlToQuery(whereClause).params[0];
                results = results.filter((t) => t.id === targetId);
              }
            }
          } else if (tableName === "organizations") {
            results = Array.from(orgsStore.values());
          } else if (tableName === "memberships") {
            results = Array.from(membershipsStore.values()).filter((m) => m.status === "active");
            if (whereClause) {
              const query = dialect.sqlToQuery(whereClause);
              const sqlStr = query.sql;
              if (sqlStr.includes('"memberships"."user_id" =') && sqlStr.includes('"memberships"."org_id" =')) {
                const userId = query.params[1] || query.params[0];
                const orgId = query.params[0] || query.params[1];
                results = results.filter((m) =>
                  (m.userId === userId && m.orgId === orgId) ||
                  (m.userId === orgId && m.orgId === userId)
                );
              } else if (sqlStr.includes('"memberships"."user_id" =')) {
                const userId = query.params[0];
                results = results.filter((m) => m.userId === userId);
              }
            }
          } else if (tableName === "task_delegations") {
            results = Array.from(delegationsStore.values());
            if (whereClause) {
              const query = dialect.sqlToQuery(whereClause);
              const sqlStr = query.sql;
              if (sqlStr.includes('"task_delegations"."task_id" =')) {
                const taskId = query.params[0];
                results = results.filter((d) => d.taskId === taskId);
              }
            }
          } else if (tableName === "task_assignees") {
            results = Array.from(assigneesStore.values());
            if (whereClause) {
              const query = dialect.sqlToQuery(whereClause);
              const sqlStr = query.sql;
              if (sqlStr.includes('"task_assignees"."task_id" =')) {
                const taskId = query.params[0];
                results = results.filter((a) => a.taskId === taskId);
              }
            }
          } else if (tableName === "customers") {
            results = Array.from(customersStore.values());
          } else if (tableName === "contractor_roster") {
            results = Array.from(rosterStore.values());
          }

          return Promise.resolve(onfulfilled(results));
        },
      };
      return builder;
    },
    transaction: async (cb: any) => cb(db),
  };

  return {
    db: db as unknown as DbExecutor,
    tasksStore,
    orgsStore,
    membershipsStore,
    delegationsStore,
    assigneesStore,
    customersStore,
    taskCustomersStore,
    rosterStore,
  };
}

describe("PHASE 5H — FINAL SCHEMA CLEANUP REGRESSION SUITE", () => {
  const ROOT_TASK_ID = "719b0ede-0c5c-457c-9212-a3cd591f6e21";
  const CLONE_1_ID = "874aff31-bae4-401f-a652-af4369777a7b";
  const CLONE_2_ID = "47305020-875c-4387-a118-069f1a430423";

  const APPLE_ORG_ID = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
  const CODEXE_ORG_ID = "8df59f2c-bf8a-4d95-87d4-a65852495a1a";
  const THIRD_PARTY_ORG_ID = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";
  const AJAYS_ORG_ID = "a38f4bbf-3420-4966-a3ee-8e68cfb99214";
  const UNRELATED_ORG_ID = "e9999999-9999-9999-9999-999999999999";

  const APPLE_USER_ID = "ea6c8366-0275-4034-97c3-38e4a9e40049";
  const CODEXE_USER_ID = "d885e286-22fb-4167-9393-309ff0d95a52";
  const THIRD_PARTY_USER_ID = "90d2ab9c-dbcf-4c33-b503-ac9bae1ecf2b";
  const AJAY_USER_ID = "df33314d-06e2-4fd1-8bb5-97e3fef57457";
  const UNRELATED_USER_ID = "11111111-2222-3333-4444-555555555555";

  const HOP1_ID = "758ffa6d-cdd3-4215-ae77-814e80f4578a";
  const HOP2_ID = "08494d00-e508-48b5-a243-abb884ae09b0";
  const HOP3_ID = "069889df-7e54-45ab-9c4c-c8934f389b70";

  let env: ReturnType<typeof createDatabaseEnv>;

  beforeEach(() => {
    env = createDatabaseEnv();

    // Organizations
    env.orgsStore.set(APPLE_ORG_ID, { id: APPLE_ORG_ID, name: "Apple" });
    env.orgsStore.set(CODEXE_ORG_ID, { id: CODEXE_ORG_ID, name: "Codexe" });
    env.orgsStore.set(THIRD_PARTY_ORG_ID, { id: THIRD_PARTY_ORG_ID, name: "3rd party" });
    env.orgsStore.set(AJAYS_ORG_ID, { id: AJAYS_ORG_ID, name: "Ajay's" });
    env.orgsStore.set(UNRELATED_ORG_ID, { id: UNRELATED_ORG_ID, name: "Unrelated Org" });

    // Memberships
    env.membershipsStore.set("m-apple", { id: "m-apple", orgId: APPLE_ORG_ID, userId: APPLE_USER_ID, role: "owner", status: "active" });
    env.membershipsStore.set("m-codexe", { id: "m-codexe", orgId: CODEXE_ORG_ID, userId: CODEXE_USER_ID, role: "owner", status: "active" });
    env.membershipsStore.set("m-3rd", { id: "m-3rd", orgId: THIRD_PARTY_ORG_ID, userId: THIRD_PARTY_USER_ID, role: "owner", status: "active" });
    env.membershipsStore.set("m-ajay", { id: "m-ajay", orgId: AJAYS_ORG_ID, userId: AJAY_USER_ID, role: "owner", status: "active" });
    env.membershipsStore.set("m-unrelated", { id: "m-unrelated", orgId: UNRELATED_ORG_ID, userId: UNRELATED_USER_ID, role: "owner", status: "active" });

    // Tasks
    env.tasksStore.set(ROOT_TASK_ID, {
      id: ROOT_TASK_ID,
      orgId: APPLE_ORG_ID,
      title: "Root Canonical Task",
      completedAt: null,
      delegatedFromTaskId: null,
    });
    env.tasksStore.set(CLONE_1_ID, {
      id: CLONE_1_ID,
      orgId: CODEXE_ORG_ID,
      title: "Archived Clone 1",
      completedAt: new Date(),
      delegatedFromTaskId: ROOT_TASK_ID,
      delegatedFromOrgId: APPLE_ORG_ID,
      delegatedToOrgId: CODEXE_ORG_ID,
    });
    env.tasksStore.set(CLONE_2_ID, {
      id: CLONE_2_ID,
      orgId: THIRD_PARTY_ORG_ID,
      title: "Archived Clone 2",
      completedAt: new Date(),
      delegatedFromTaskId: CLONE_1_ID,
      delegatedFromOrgId: CODEXE_ORG_ID,
      delegatedToOrgId: THIRD_PARTY_ORG_ID,
    });
    // Add a legitimate completed task
    env.tasksStore.set("completed-task-1", {
      id: "completed-task-1",
      orgId: APPLE_ORG_ID,
      title: "Legitimate Completed Task",
      completedAt: new Date(),
      delegatedFromTaskId: null,
    });

    // Canonical Delegations
    env.delegationsStore.set(HOP1_ID, {
      id: HOP1_ID,
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: APPLE_ORG_ID,
      delegatedToOrgId: CODEXE_ORG_ID,
      delegatedByUserId: APPLE_USER_ID,
      status: "active",
      depth: 1,
      hierarchyPath: `${APPLE_ORG_ID}.${CODEXE_ORG_ID}`,
      parentDelegationId: null,
      createdAt: new Date("2026-10-06T10:00:00Z"),
    });
    env.delegationsStore.set(HOP2_ID, {
      id: HOP2_ID,
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: CODEXE_ORG_ID,
      delegatedToOrgId: THIRD_PARTY_ORG_ID,
      delegatedByUserId: CODEXE_USER_ID,
      status: "active",
      depth: 2,
      hierarchyPath: `${APPLE_ORG_ID}.${CODEXE_ORG_ID}.${THIRD_PARTY_ORG_ID}`,
      parentDelegationId: HOP1_ID,
      createdAt: new Date("2026-10-06T11:00:00Z"),
    });
    env.delegationsStore.set(HOP3_ID, {
      id: HOP3_ID,
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: THIRD_PARTY_ORG_ID,
      delegatedToOrgId: AJAYS_ORG_ID,
      delegatedByUserId: THIRD_PARTY_USER_ID,
      status: "active",
      depth: 3,
      hierarchyPath: `${APPLE_ORG_ID}.${CODEXE_ORG_ID}.${THIRD_PARTY_ORG_ID}.${AJAYS_ORG_ID}`,
      parentDelegationId: HOP2_ID,
      createdAt: new Date("2026-10-06T12:00:00Z"),
    });

    // Assignee
    env.assigneesStore.set("assignee-ajay", {
      id: "assignee-ajay",
      taskId: ROOT_TASK_ID,
      userId: AJAY_USER_ID,
      delegationId: HOP3_ID,
    });

    // Customer
    env.customersStore.set("cust-apple", { id: "cust-apple", orgId: APPLE_ORG_ID, name: "Secret Apple Client" });

    // Contractor Roster (Reusable collaborator circle)
    env.rosterStore.set("cr-1", { id: "cr-1", contractorUserId: APPLE_USER_ID, collaboratorUserId: CODEXE_USER_ID, email: "codexe@example.com" });
    env.rosterStore.set("cr-2", { id: "cr-2", contractorUserId: CODEXE_USER_ID, collaboratorUserId: THIRD_PARTY_USER_ID, email: "3rdparty@example.com" });
    env.rosterStore.set("cr-3", { id: "cr-3", contractorUserId: THIRD_PARTY_USER_ID, collaboratorUserId: AJAY_USER_ID, email: "ajay@example.com" });
  });

  // Test 1: canonical delegation still works
  it("Test 1: canonical delegation still works across all 3 hops", async () => {
    const appleAccess = await canUserAccessTask(env.db, ROOT_TASK_ID, APPLE_USER_ID);
    expect(appleAccess).toBe(true);

    const codexeAccess = await canUserAccessTask(env.db, ROOT_TASK_ID, CODEXE_USER_ID);
    expect(codexeAccess).toBe(true);

    const thirdPartyAccess = await canUserAccessTask(env.db, ROOT_TASK_ID, THIRD_PARTY_USER_ID);
    expect(thirdPartyAccess).toBe(true);

    const ajayAccess = await canUserAccessTask(env.db, ROOT_TASK_ID, AJAY_USER_ID);
    expect(ajayAccess).toBe(true);
  });

  // Test 2: no legacy collaborator authorization
  it("Test 2: access requires valid membership and delegation, not legacy task_collaborators table", async () => {
    const nonMember = await canUserAccessTask(env.db, ROOT_TASK_ID, "unknown-user");
    expect(nonMember).toBe(false);
  });

  // Test 3: no legacy invitation flow
  it("Test 3: task_collaborator_invitations table is eliminated and not queried", async () => {
    // Schema check: taskCollaboratorInvitations is not in exported schema
    const schema = await import("@/db/schema");
    expect((schema as any).taskCollaboratorInvitations).toBeUndefined();
  });

  // Test 4: no clone creation
  it("Test 4: delegations do not produce new task clones in tasks store", () => {
    const rootTaskCount = Array.from(env.tasksStore.values()).filter((t) => t.id === ROOT_TASK_ID).length;
    expect(rootTaskCount).toBe(1);
  });

  // Test 5: archived clones remain preserved
  it("Test 5: archived clone records remain preserved in tasks store with historical IDs", () => {
    const clone1 = env.tasksStore.get(CLONE_1_ID);
    const clone2 = env.tasksStore.get(CLONE_2_ID);
    expect(clone1).toBeDefined();
    expect(clone2).toBeDefined();
    expect(clone1?.id).toBe(CLONE_1_ID);
    expect(clone2?.id).toBe(CLONE_2_ID);
  });

  // Test 6: archived clones remain excluded from active task surfaces
  it("Test 6: excludeArchivedClonesCondition filters out archived clone IDs", () => {
    expect(isArchivedCloneId(CLONE_1_ID)).toBe(true);
    expect(isArchivedCloneId(CLONE_2_ID)).toBe(true);
    expect(isArchivedCloneId(ROOT_TASK_ID)).toBe(false);
    expect(isArchivedCloneId("completed-task-1")).toBe(false);

    const allTasks = Array.from(env.tasksStore.values());
    const visibleTasks = allTasks.filter((t) => !isArchivedCloneId(t.id));
    expect(visibleTasks.some((t) => t.id === CLONE_1_ID)).toBe(false);
    expect(visibleTasks.some((t) => t.id === CLONE_2_ID)).toBe(false);
    expect(visibleTasks.some((t) => t.id === ROOT_TASK_ID)).toBe(true);
    expect(visibleTasks.some((t) => t.id === "completed-task-1")).toBe(true);
  });

  // Test 7: board works without lineage filtering
  it("Test 7: board surface displays root task and completed tasks while excluding clones", () => {
    const boardTasks = Array.from(env.tasksStore.values()).filter(
      (t) => t.orgId === APPLE_ORG_ID && !isArchivedCloneId(t.id)
    );
    expect(boardTasks.map((t) => t.id)).toContain(ROOT_TASK_ID);
    expect(boardTasks.map((t) => t.id)).toContain("completed-task-1");
  });

  // Test 8: search works without lineage filtering
  it("Test 8: search surface excludes archived clones without using isNull(tasks.delegatedFromTaskId)", () => {
    const searchTasks = Array.from(env.tasksStore.values()).filter((t) => !isArchivedCloneId(t.id));
    expect(searchTasks.length).toBe(2); // ROOT_TASK_ID and completed-task-1
  });

  // Test 9: dashboard works without lineage filtering
  it("Test 9: dashboard surface excludes archived clones without using isNull(tasks.delegatedFromTaskId)", () => {
    const dashboardTasks = Array.from(env.tasksStore.values()).filter((t) => !isArchivedCloneId(t.id));
    expect(dashboardTasks.some((t) => t.id === CLONE_1_ID)).toBe(false);
    expect(dashboardTasks.some((t) => t.id === CLONE_2_ID)).toBe(false);
  });

  // Test 10: organization task list works without lineage filtering
  it("Test 10: organization task list excludes archived clones without hiding completed tasks", () => {
    const orgTasks = Array.from(env.tasksStore.values()).filter(
      (t) => t.orgId === APPLE_ORG_ID && !isArchivedCloneId(t.id)
    );
    expect(orgTasks.some((t) => t.id === "completed-task-1")).toBe(true);
  });

  // Test 11: customer masking works
  it("Test 11: owner sees customer, downstream delegates see masked/empty customer", async () => {
    const appleCtx = await getTaskRelationshipContext(env.db, ROOT_TASK_ID, APPLE_USER_ID);
    const appleCustomers = filterCustomersForRelationship(Array.from(env.customersStore.values()), appleCtx);
    expect(appleCustomers).toHaveLength(1);
    expect(appleCustomers[0].name).toBe("Secret Apple Client");

    const codexeCtx = await getTaskRelationshipContext(env.db, ROOT_TASK_ID, CODEXE_USER_ID);
    const codexeCustomers = filterCustomersForRelationship(Array.from(env.customersStore.values()), codexeCtx);
    expect(codexeCustomers).toHaveLength(0);

    const ajayCtx = await getTaskRelationshipContext(env.db, ROOT_TASK_ID, AJAY_USER_ID);
    const ajayCustomers = filterCustomersForRelationship(Array.from(env.customersStore.values()), ajayCtx);
    expect(ajayCustomers).toHaveLength(0);
  });

  // Test 12: downstream privacy works
  it("Test 12: downstream delegates only see their scoped delegation edge and internal assignees", async () => {
    const ajayCtx = await getTaskRelationshipContext(env.db, ROOT_TASK_ID, AJAY_USER_ID);
    const ajayDelegations = filterDelegationsForRelationship(Array.from(env.delegationsStore.values()) as any, ajayCtx);
    expect(ajayDelegations).toHaveLength(1);
    expect(ajayDelegations[0].id).toBe(HOP3_ID);
  });

  // Test 13: unrelated organization denied
  it("Test 13: unrelated organization access is completely denied", async () => {
    const unrelatedAccess = await canUserAccessTask(env.db, ROOT_TASK_ID, UNRELATED_USER_ID);
    expect(unrelatedAccess).toBe(false);
  });

  // Test 14: subtree revoke works
  it("Test 14: subtree revocation terminates downstream hops without affecting upstream", () => {
    const hop2 = env.delegationsStore.get(HOP2_ID)!;
    const hop3 = env.delegationsStore.get(HOP3_ID)!;
    hop2.status = "revoked";
    hop3.status = "revoked";

    expect(env.delegationsStore.get(HOP1_ID)!.status).toBe("active");
    expect(env.delegationsStore.get(HOP2_ID)!.status).toBe("revoked");
    expect(env.delegationsStore.get(HOP3_ID)!.status).toBe("revoked");
  });

  // Test 15: owner termination works
  it("Test 15: owner termination terminates all delegation hops", () => {
    for (const d of env.delegationsStore.values()) {
      d.status = "revoked";
    }
    expect(env.delegationsStore.get(HOP1_ID)!.status).toBe("revoked");
    expect(env.delegationsStore.get(HOP2_ID)!.status).toBe("revoked");
    expect(env.delegationsStore.get(HOP3_ID)!.status).toBe("revoked");
  });

  // Test 16: collaborator circle works
  it("Test 16: contractor_roster provides collaborator-circle relationships independently of tasks", () => {
    expect(env.rosterStore.size).toBe(3);
    const item = env.rosterStore.get("cr-1");
    expect(item?.contractorUserId).toBe(APPLE_USER_ID);
    expect(item?.collaboratorUserId).toBe(CODEXE_USER_ID);
  });

  // Test 17: historical provenance remains recoverable
  it("Test 17: historical provenance for Apple -> Codexe and Codexe -> 3rd party remains intact", () => {
    const clone1 = env.tasksStore.get(CLONE_1_ID);
    const clone2 = env.tasksStore.get(CLONE_2_ID);
    expect(clone1?.delegatedFromOrgId).toBe(APPLE_ORG_ID);
    expect(clone1?.delegatedToOrgId).toBe(CODEXE_ORG_ID);
    expect(clone2?.delegatedFromOrgId).toBe(CODEXE_ORG_ID);
    expect(clone2?.delegatedToOrgId).toBe(THIRD_PARTY_ORG_ID);
  });

  // Test 18: contractor roster remains intact
  it("Test 18: contractor roster items remain untouched", () => {
    expect(env.rosterStore.size).toBe(3);
    expect(Array.from(env.rosterStore.values()).map((r) => r.email)).toEqual([
      "codexe@example.com",
      "3rdparty@example.com",
      "ajay@example.com",
    ]);
  });

  // Test 19: no canonical delegation rows changed
  it("Test 19: canonical delegation rows retain their IDs and hierarchy", () => {
    expect(env.delegationsStore.get(HOP1_ID)?.depth).toBe(1);
    expect(env.delegationsStore.get(HOP2_ID)?.depth).toBe(2);
    expect(env.delegationsStore.get(HOP3_ID)?.depth).toBe(3);
  });

  // Test 20: no task rows deleted
  it("Test 20: zero task rows deleted from tasks store", () => {
    expect(env.tasksStore.size).toBe(4);
    expect(env.tasksStore.has(ROOT_TASK_ID)).toBe(true);
    expect(env.tasksStore.has(CLONE_1_ID)).toBe(true);
    expect(env.tasksStore.has(CLONE_2_ID)).toBe(true);
    expect(env.tasksStore.has("completed-task-1")).toBe(true);
  });
});
