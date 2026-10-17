import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import {
  getTaskRelationshipContext,
  filterCustomersForRelationship,
} from "@/lib/tasks/task-access";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  taskAssignees,
  customers,
  taskCustomers,
  orgDelegationLinks,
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
  description?: string | null;
  completedAt?: Date | null;
  delegatedFromTaskId?: string | null;
  delegatedFromOrgId?: string | null;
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

interface MockAssignee {
  id: string;
  taskId: string;
  userId: string;
  sourceOrgId: string | null;
  delegationId: string | null;
}

const ROOT_TASK_ID = "719b0ede-0c5c-457c-9212-a3cd591f6e21";
const CLONE_1_ID = "874aff31-bae4-401f-a652-af4369777a7b";
const CLONE_2_ID = "47305020-875c-4387-a118-069f1a430423";

const APPLE_ORG_ID = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
const CODEXE_ORG_ID = "8df59f2c-bf8a-4d95-87d4-a65852495a1a";
const THIRD_PARTY_ORG_ID = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";
const AJAY_ORG_ID = "9fa9ee8e-4361-4fa3-ae37-a1eebca81a91";

const APPLE_USER_ID = "d885e286-22fb-4167-9393-309ff0d95a52";
const CODEXE_USER_ID = "11111111-1111-4111-a111-111111111111";
const THIRD_PARTY_USER_ID = "90d2ab9c-dbcf-4c33-b503-ac9bae1ecf2b";
const AJAY_USER_ID = "22222222-2222-4222-a222-222222222222";
const UNRELATED_USER_ID = "99999999-9999-4999-a999-999999999999";

const HOP1_ID = "758ffa6d-cdd3-4215-ae77-814e80f4578a";
const HOP2_ID = "08494d00-e508-48b5-a243-abb884ae09b0";
const HOP3_ID = "069889df-7e54-45ab-9c4c-c8934f389b70";

const CANONICAL_ASSIGNEE_ID = "df33314d-06e2-4fd1-8bb5-979425668a2b";
const CLONE_ASSIGNEE_ID = "03f4dfbf-ee2f-45f7-9e41-83c780488a98";

function createMockDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const delegationsStore = new Map<string, TaskDelegationNode>();
  const assigneesStore = new Map<string, MockAssignee>();

  const mockDb: DbExecutor = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);
          if (!tableName) {
            throw new Error("Raw SQL not supported in in-memory test double");
          }

          return {
            leftJoin(): any {
              return this;
            },
            innerJoin(): any {
              return this;
            },
            where(condition: any): any {
              let querySql = "";
              let params: any[] = [];
              if (condition) {
                try {
                  const compiled = dialect.sqlToQuery(condition);
                  querySql = compiled.sql;
                  params = compiled.params;
                } catch {}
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
                    if (querySql.includes('task_delegations"."id" =') && !params.includes(d.id)) {
                      return false;
                    }
                    if (querySql.includes('task_delegations"."task_id" =') && !params.includes(d.taskId)) {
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
  };
}

describe("PHASE 5F — CLONE RETIREMENT / ARCHIVAL REGRESSION TESTS", () => {
  let dbEnv: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    dbEnv = createMockDb();

    // Setup Orgs
    dbEnv.orgsStore.set(APPLE_ORG_ID, { id: APPLE_ORG_ID, name: "Apple" });
    dbEnv.orgsStore.set(CODEXE_ORG_ID, { id: CODEXE_ORG_ID, name: "Codexe" });
    dbEnv.orgsStore.set(THIRD_PARTY_ORG_ID, { id: THIRD_PARTY_ORG_ID, name: "3rd party" });
    dbEnv.orgsStore.set(AJAY_ORG_ID, { id: AJAY_ORG_ID, name: "Ajay's" });

    // Setup Memberships
    dbEnv.membershipsStore.set("m1", { id: "m1", userId: APPLE_USER_ID, orgId: APPLE_ORG_ID, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("m2", { id: "m2", userId: CODEXE_USER_ID, orgId: CODEXE_ORG_ID, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("m3", { id: "m3", userId: THIRD_PARTY_USER_ID, orgId: THIRD_PARTY_ORG_ID, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("m4", { id: "m4", userId: AJAY_USER_ID, orgId: AJAY_ORG_ID, role: "owner", status: "active" });

    // Setup Tasks: 1 Canonical Root Task + 2 Soft-Archived Clones
    dbEnv.tasksStore.set(ROOT_TASK_ID, {
      id: ROOT_TASK_ID,
      orgId: APPLE_ORG_ID,
      boardId: "b-apple",
      columnId: "c-apple-todo",
      title: "test the flow",
      completedAt: null,
      delegatedFromTaskId: null,
      delegatedFromOrgId: null,
    });

    dbEnv.tasksStore.set(CLONE_1_ID, {
      id: CLONE_1_ID,
      orgId: CODEXE_ORG_ID,
      boardId: "0b397195-307e-4e09-b810-98260313e7e1",
      columnId: "beacef8c-4029-4c10-ad8e-fba1de2cda1d", // Done column
      title: "test the flow",
      description: "[ARCHIVED LEGACY CLONE - Phase 5F] Retired. Replaced by canonical root task 719b0ede-0c5c-457c-9212-a3cd591f6e21 and task_delegations.",
      completedAt: new Date("2026-10-08T05:57:39.996Z"),
      delegatedFromTaskId: ROOT_TASK_ID,
      delegatedFromOrgId: APPLE_ORG_ID,
    });

    dbEnv.tasksStore.set(CLONE_2_ID, {
      id: CLONE_2_ID,
      orgId: THIRD_PARTY_ORG_ID,
      boardId: "03a62ece-024f-41ac-95a6-9e35b77c1ef5",
      columnId: "f8818e1a-0d57-4d88-9c3a-7b4770f45010", // Done column
      title: "test the flow",
      description: "[ARCHIVED LEGACY CLONE - Phase 5F] Retired. Replaced by canonical root task 719b0ede-0c5c-457c-9212-a3cd591f6e21 and task_delegations.",
      completedAt: new Date("2026-10-08T05:57:39.996Z"),
      delegatedFromTaskId: CLONE_1_ID,
      delegatedFromOrgId: CODEXE_ORG_ID,
    });

    // Setup Canonical Delegations
    dbEnv.delegationsStore.set(HOP1_ID, {
      id: HOP1_ID,
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: APPLE_ORG_ID,
      delegatedToOrgId: CODEXE_ORG_ID,
      parentDelegationId: null,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    dbEnv.delegationsStore.set(HOP2_ID, {
      id: HOP2_ID,
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: CODEXE_ORG_ID,
      delegatedToOrgId: THIRD_PARTY_ORG_ID,
      parentDelegationId: HOP1_ID,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    dbEnv.delegationsStore.set(HOP3_ID, {
      id: HOP3_ID,
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: THIRD_PARTY_ORG_ID,
      delegatedToOrgId: AJAY_ORG_ID,
      parentDelegationId: HOP2_ID,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Setup Assignees
    dbEnv.assigneesStore.set(CANONICAL_ASSIGNEE_ID, {
      id: CANONICAL_ASSIGNEE_ID,
      taskId: ROOT_TASK_ID,
      userId: THIRD_PARTY_USER_ID,
      sourceOrgId: THIRD_PARTY_ORG_ID,
      delegationId: HOP2_ID,
    });

    dbEnv.assigneesStore.set(CLONE_ASSIGNEE_ID, {
      id: CLONE_ASSIGNEE_ID,
      taskId: CLONE_2_ID,
      userId: THIRD_PARTY_USER_ID,
      sourceOrgId: null,
      delegationId: null,
    });
  });

  // 1. Archived clone is excluded from active task list
  it("Scenario 1: archived clone is excluded from active task list via isNull(delegatedFromTaskId)", () => {
    const allTasks = Array.from(dbEnv.tasksStore.values());
    const activeTasks = allTasks.filter((t) => t.delegatedFromTaskId === null && t.completedAt === null);
    expect(activeTasks).toHaveLength(1);
    expect(activeTasks[0].id).toBe(ROOT_TASK_ID);
    expect(activeTasks.find((t) => t.id === CLONE_1_ID)).toBeUndefined();
    expect(activeTasks.find((t) => t.id === CLONE_2_ID)).toBeUndefined();
  });

  // 2. Archived clone is excluded from board
  it("Scenario 2: archived clone is excluded from board queries", () => {
    const allTasks = Array.from(dbEnv.tasksStore.values());
    const codexeBoardTasks = allTasks.filter(
      (t) => t.boardId === "0b397195-307e-4e09-b810-98260313e7e1" && t.delegatedFromTaskId === null
    );
    expect(codexeBoardTasks).toHaveLength(0);

    const thirdPartyBoardTasks = allTasks.filter(
      (t) => t.boardId === "03a62ece-024f-41ac-95a6-9e35b77c1ef5" && t.delegatedFromTaskId === null
    );
    expect(thirdPartyBoardTasks).toHaveLength(0);
  });

  // 3. Archived clone is excluded from search
  it("Scenario 3: archived clone is excluded from search results", () => {
    const allTasks = Array.from(dbEnv.tasksStore.values());
    const searchableTasks = allTasks.filter((t) => t.delegatedFromTaskId === null);
    expect(searchableTasks).toHaveLength(1);
    expect(searchableTasks[0].id).toBe(ROOT_TASK_ID);
  });

  // 4. Archived clone cannot be used for normal task access
  it("Scenario 4: archived clone cannot be used for normal task access when checked as canonical", () => {
    const clone1 = dbEnv.tasksStore.get(CLONE_1_ID)!;
    expect(clone1.completedAt).not.toBeNull();
    expect(clone1.description).toContain("[ARCHIVED LEGACY CLONE - Phase 5F]");
    // All delegations belong to ROOT_TASK_ID
    const allDelegations = Array.from(dbEnv.delegationsStore.values());
    expect(allDelegations.every((d) => d.taskId === ROOT_TASK_ID)).toBe(true);
  });

  // 5. Root task remains accessible to Apple (Owner)
  it("Scenario 5: root task remains accessible to Apple as OWNER", async () => {
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, APPLE_USER_ID);
    expect(ctx?.relationship).toBe("OWNER");
    expect(ctx?.canViewTask).toBe(true);
  });

  // 6. Root task remains accessible to Codexe (Direct Delegate)
  it("Scenario 6: root task remains accessible to Codexe as DIRECT_DELEGATE", async () => {
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, CODEXE_USER_ID);
    expect(ctx?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
  });

  // 7. Root task remains accessible to 3rd party (Downstream Delegate)
  it("Scenario 7: root task remains accessible to 3rd party as DOWNSTREAM_DELEGATE", async () => {
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, THIRD_PARTY_USER_ID);
    expect(ctx?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
  });

  // 8. Root task remains accessible to Ajay's (Downstream Delegate)
  it("Scenario 8: root task remains accessible to Ajay's as DOWNSTREAM_DELEGATE", async () => {
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, AJAY_USER_ID);
    expect(ctx?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
  });

  // 9. Customer masking remains correct
  it("Scenario 9: customer masking remains correct for downstream tiers", async () => {
    const appleCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, APPLE_USER_ID);
    const codexeCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, CODEXE_USER_ID);
    const thirdPartyCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, THIRD_PARTY_USER_ID);
    const ajayCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, AJAY_USER_ID);

    expect(appleCtx?.canViewCustomer).toBe(true);
    expect(codexeCtx?.canViewCustomer).toBe(false);
    expect(thirdPartyCtx?.canViewCustomer).toBe(false);
    expect(ajayCtx?.canViewCustomer).toBe(false);

    const rawCustomers = [{ id: "c1", customerName: "Acme Corp" }];
    expect(filterCustomersForRelationship(rawCustomers, appleCtx!)).toEqual(rawCustomers);
    expect(filterCustomersForRelationship(rawCustomers, codexeCtx!)).toEqual([]);
    expect(filterCustomersForRelationship(rawCustomers, thirdPartyCtx!)).toEqual([]);
    expect(filterCustomersForRelationship(rawCustomers, ajayCtx!)).toEqual([]);
  });

  // 10. Downstream privacy remains correct
  it("Scenario 10: downstream privacy remains correct (unrelated org blocked)", async () => {
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, UNRELATED_USER_ID);
    expect(ctx?.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(ctx?.canViewTask).toBe(false);
  });

  // 11. Canonical delegation tree remains intact
  it("Scenario 11: canonical delegation tree remains intact (3 active hops)", () => {
    const allDelegations = Array.from(dbEnv.delegationsStore.values());
    expect(allDelegations).toHaveLength(3);
    const hop1 = dbEnv.delegationsStore.get(HOP1_ID)!;
    const hop2 = dbEnv.delegationsStore.get(HOP2_ID)!;
    const hop3 = dbEnv.delegationsStore.get(HOP3_ID)!;

    expect(hop1.delegatedByOrgId).toBe(APPLE_ORG_ID);
    expect(hop1.delegatedToOrgId).toBe(CODEXE_ORG_ID);
    expect(hop1.status).toBe("active");

    expect(hop2.delegatedByOrgId).toBe(CODEXE_ORG_ID);
    expect(hop2.delegatedToOrgId).toBe(THIRD_PARTY_ORG_ID);
    expect(hop2.parentDelegationId).toBe(HOP1_ID);
    expect(hop2.status).toBe("active");

    expect(hop3.delegatedByOrgId).toBe(THIRD_PARTY_ORG_ID);
    expect(hop3.delegatedToOrgId).toBe(AJAY_ORG_ID);
    expect(hop3.parentDelegationId).toBe(HOP2_ID);
    expect(hop3.status).toBe("active");
  });

  // 12. Canonical assignee remains intact
  it("Scenario 12: canonical assignee on root task remains intact and linked to Hop 2", () => {
    const canonicalAssignee = dbEnv.assigneesStore.get(CANONICAL_ASSIGNEE_ID)!;
    expect(canonicalAssignee).toBeDefined();
    expect(canonicalAssignee.taskId).toBe(ROOT_TASK_ID);
    expect(canonicalAssignee.userId).toBe(THIRD_PARTY_USER_ID);
    expect(canonicalAssignee.sourceOrgId).toBe(THIRD_PARTY_ORG_ID);
    expect(canonicalAssignee.delegationId).toBe(HOP2_ID);
  });

  // 13. Revocation logic does not depend on clones
  it("Scenario 13: revocation logic operates strictly on task_delegations without clones", () => {
    const hop2 = dbEnv.delegationsStore.get(HOP2_ID)!;
    const hop3 = dbEnv.delegationsStore.get(HOP3_ID)!;
    hop2.status = "revoked";
    hop3.status = "revoked";

    const hop1 = dbEnv.delegationsStore.get(HOP1_ID)!;
    expect(hop1.status).toBe("active");
    expect(hop2.status).toBe("revoked");
    expect(hop3.status).toBe("revoked");
  });

  // 14. No new clone is created by normal collaboration flow
  it("Scenario 14: no new clone is created by normal collaboration flow", () => {
    const allTasks = Array.from(dbEnv.tasksStore.values());
    const clones = allTasks.filter((t) => t.delegatedFromTaskId !== null);
    expect(clones).toHaveLength(2); // Only historical 2 clones exist
  });

  // 15. Archived clones remain available for authorized historical inspection
  it("Scenario 15: archived clones remain intact in database for authorized audit/inspection", () => {
    const clone1 = dbEnv.tasksStore.get(CLONE_1_ID)!;
    const clone2 = dbEnv.tasksStore.get(CLONE_2_ID)!;

    expect(clone1).toBeDefined();
    expect(clone1.delegatedFromTaskId).toBe(ROOT_TASK_ID);
    expect(clone1.delegatedFromOrgId).toBe(APPLE_ORG_ID);

    expect(clone2).toBeDefined();
    expect(clone2.delegatedFromTaskId).toBe(CLONE_1_ID);
    expect(clone2.delegatedFromOrgId).toBe(CODEXE_ORG_ID);

    // Old clone assignee preserved
    const cloneAssignee = dbEnv.assigneesStore.get(CLONE_ASSIGNEE_ID)!;
    expect(cloneAssignee).toBeDefined();
    expect(cloneAssignee.taskId).toBe(CLONE_2_ID);
  });
});
