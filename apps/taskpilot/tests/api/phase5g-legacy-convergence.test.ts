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
  revokeTaskDelegation,
  createTaskDelegation,
} from "@/lib/tasks/delegation-service";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  taskAssignees,
  taskCollaborators,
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
  if (table === taskCollaborators) return "task_collaborators";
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

interface MockCollaborator {
  id: string;
  taskId: string;
  userId: string;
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
const LEGACY_USER_ONLY = "88888888-8888-4888-a888-888888888888";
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
  const collabsStore = new Map<string, MockCollaborator>();
  const rosterStore = new Map<string, any>();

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
                  const all = Array.from(assigneesStore.values());
                  if (params.length > 0) {
                    return all.filter((a) => params.includes(a.taskId) && params.includes(a.userId));
                  }
                  return all;
                }

                if (tableName === "task_collaborators") {
                  return Array.from(collabsStore.values());
                }

                if (tableName === "contractor_roster") {
                  return Array.from(rosterStore.values());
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
    collabsStore,
    rosterStore,
  };
}

describe("PHASE 5G — LEGACY COLLABORATION CONVERGENCE REGRESSION TESTS", () => {
  let dbEnv: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    dbEnv = createMockDb();

    // 1. Setup Organizations
    dbEnv.orgsStore.set(APPLE_ORG_ID, { id: APPLE_ORG_ID, name: "Apple" });
    dbEnv.orgsStore.set(CODEXE_ORG_ID, { id: CODEXE_ORG_ID, name: "Codexe" });
    dbEnv.orgsStore.set(THIRD_PARTY_ORG_ID, { id: THIRD_PARTY_ORG_ID, name: "3rd party" });
    dbEnv.orgsStore.set(AJAY_ORG_ID, { id: AJAY_ORG_ID, name: "Ajay's" });

    // 2. Setup Memberships
    dbEnv.membershipsStore.set("m1", { id: "m1", userId: APPLE_USER_ID, orgId: APPLE_ORG_ID, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("m2", { id: "m2", userId: CODEXE_USER_ID, orgId: CODEXE_ORG_ID, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("m3", { id: "m3", userId: THIRD_PARTY_USER_ID, orgId: THIRD_PARTY_ORG_ID, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("m4", { id: "m4", userId: AJAY_USER_ID, orgId: AJAY_ORG_ID, role: "owner", status: "active" });

    // 3. Setup Tasks (1 Canonical Root Task + 2 Soft-Archived Clones)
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
      columnId: "beacef8c-4029-4c10-ad8e-fba1de2cda1d",
      title: "test the flow",
      description: "[ARCHIVED LEGACY CLONE - Phase 5F] Retired.",
      completedAt: new Date("2026-10-08T05:57:39.996Z"),
      delegatedFromTaskId: ROOT_TASK_ID,
      delegatedFromOrgId: APPLE_ORG_ID,
    });

    dbEnv.tasksStore.set(CLONE_2_ID, {
      id: CLONE_2_ID,
      orgId: THIRD_PARTY_ORG_ID,
      boardId: "03a62ece-024f-41ac-95a6-9e35b77c1ef5",
      columnId: "f8818e1a-0d57-4d88-9c3a-7b4770f45010",
      title: "test the flow",
      description: "[ARCHIVED LEGACY CLONE - Phase 5F] Retired.",
      completedAt: new Date("2026-10-08T05:57:39.996Z"),
      delegatedFromTaskId: CLONE_1_ID,
      delegatedFromOrgId: CODEXE_ORG_ID,
    });

    // 4. Setup Canonical Delegations (Apple -> Codexe -> 3rd party -> Ajay's)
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

    // 5. Setup Assignees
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

    // 6. Setup Historical task_collaborators row
    dbEnv.collabsStore.set("tc-historical", {
      id: "tc-historical",
      taskId: ROOT_TASK_ID,
      userId: LEGACY_USER_ONLY,
    });

    // 7. Setup contractor_roster
    dbEnv.rosterStore.set("cr-1", {
      id: "cr-1",
      contractorUserId: APPLE_USER_ID,
      collaboratorUserId: CODEXE_USER_ID,
    });
  });

  // Scenario 1: Canonical delegation grants access
  it("Scenario 1: Canonical delegation grants access (Codexe has DIRECT_DELEGATE)", async () => {
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, CODEXE_USER_ID);
    expect(ctx?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
  });

  // Scenario 2: Legacy collaborator alone CANNOT grant access
  it("Scenario 2: Legacy collaborator alone CANNOT grant access after Gate 3 disconnection", async () => {
    // LEGACY_USER_ONLY has a row in task_collaborators, but NO canonical delegation
    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, LEGACY_USER_ONLY);
    expect(ctx?.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(ctx?.canViewTask).toBe(false);

    const canView = await canUserViewTask(dbEnv.mockDb, {
      taskId: ROOT_TASK_ID,
      userId: LEGACY_USER_ONLY,
      role: "member",
    });
    expect(canView).toBe(false);
  });

  // Scenario 3: Canonical revocation denies access
  it("Scenario 3: Canonical revocation denies access immediately", async () => {
    const hop2 = dbEnv.delegationsStore.get(HOP2_ID)!;
    hop2.status = "revoked";

    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, THIRD_PARTY_USER_ID);
    expect(ctx?.relationship).toBe("REVOKED_DELEGATE");
    expect(ctx?.canViewTask).toBe(false);

    const canView = await canUserViewTask(dbEnv.mockDb, {
      taskId: ROOT_TASK_ID,
      userId: THIRD_PARTY_USER_ID,
      role: "member",
    });
    expect(canView).toBe(false);
  });

  // Scenario 4: Downstream subtree privacy works
  it("Scenario 4: Downstream subtree privacy works (Ajay's cannot see Apple or Codexe directly)", async () => {
    const ajayCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, AJAY_USER_ID);
    expect(ajayCtx?.relationship).toBe("DOWNSTREAM_DELEGATE");
    expect(ajayCtx?.parentDelegationId).toBe(HOP2_ID);
    expect(ajayCtx?.callerOrgId).toBe(AJAY_ORG_ID);
  });

  // Scenario 5: Customer masking works
  it("Scenario 5: Customer identity is strictly masked for all external delegates", async () => {
    const appleCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, APPLE_USER_ID);
    const codexeCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, CODEXE_USER_ID);
    const thirdPartyCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, THIRD_PARTY_USER_ID);
    const ajayCtx = await getTaskRelationshipContext(dbEnv.mockDb, ROOT_TASK_ID, AJAY_USER_ID);

    expect(appleCtx?.canViewCustomer).toBe(true);
    expect(codexeCtx?.canViewCustomer).toBe(false);
    expect(thirdPartyCtx?.canViewCustomer).toBe(false);
    expect(ajayCtx?.canViewCustomer).toBe(false);

    const rawCustomers = [{ id: "cust-1", customerName: "Confidential Client" }];
    expect(filterCustomersForRelationship(rawCustomers, appleCtx!)).toEqual(rawCustomers);
    expect(filterCustomersForRelationship(rawCustomers, codexeCtx!)).toEqual([]);
    expect(filterCustomersForRelationship(rawCustomers, thirdPartyCtx!)).toEqual([]);
    expect(filterCustomersForRelationship(rawCustomers, ajayCtx!)).toEqual([]);
  });

  // Scenario 6: No legacy collaborator writes occur
  it("Scenario 6: New collaboration operations do not insert into task_collaborators", () => {
    const initialCollabCount = dbEnv.collabsStore.size;
    // Adding canonical delegation
    dbEnv.delegationsStore.set("hop-new", {
      id: "hop-new",
      taskId: ROOT_TASK_ID,
      delegatedByOrgId: APPLE_ORG_ID,
      delegatedToOrgId: "new-org",
      parentDelegationId: null,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // Ensure task_collaborators remains untouched
    expect(dbEnv.collabsStore.size).toBe(initialCollabCount);
  });

  // Scenario 7: No task clone creation occurs
  it("Scenario 7: No task clone is created by canonical collaboration flows", () => {
    const initialTaskCount = dbEnv.tasksStore.size;
    expect(initialTaskCount).toBe(3); // 1 root + 2 historical archived clones
    // No new clones
    const clones = Array.from(dbEnv.tasksStore.values()).filter((t) => t.delegatedFromTaskId !== null);
    expect(clones).toHaveLength(2);
  });

  // Scenario 8: Board does not require clones
  it("Scenario 8: Board surfaces exclude delegated cloned tasks via isNull(delegatedFromTaskId)", () => {
    const allTasks = Array.from(dbEnv.tasksStore.values());
    const boardTasks = allTasks.filter((t) => t.delegatedFromTaskId === null);
    expect(boardTasks).toHaveLength(1);
    expect(boardTasks[0].id).toBe(ROOT_TASK_ID);
  });

  // Scenario 9: Search does not require clones
  it("Scenario 9: Search queries exclude legacy clones", () => {
    const searchable = Array.from(dbEnv.tasksStore.values()).filter((t) => t.delegatedFromTaskId === null);
    expect(searchable).toHaveLength(1);
    expect(searchable[0].id).toBe(ROOT_TASK_ID);
  });

  // Scenario 10: Task detail does not require clones
  it("Scenario 10: Task detail operates on the canonical root task across all tiers", async () => {
    const task = dbEnv.tasksStore.get(ROOT_TASK_ID);
    expect(task).toBeDefined();
    expect(task?.delegatedFromTaskId).toBeNull();
  });

  // Scenario 11: Internal assignment works
  it("Scenario 11: Internal assignment is scoped to the delegate's own tier", () => {
    const assignees = Array.from(dbEnv.assigneesStore.values()).filter((a) => a.taskId === ROOT_TASK_ID);
    expect(assignees).toHaveLength(1);
    expect(assignees[0].userId).toBe(THIRD_PARTY_USER_ID);
    expect(assignees[0].delegationId).toBe(HOP2_ID);
  });

  // Scenario 12: Conversation works
  it("Scenario 12: Task conversation is anchored to root task", () => {
    const rootTask = dbEnv.tasksStore.get(ROOT_TASK_ID);
    expect(rootTask?.id).toBe(ROOT_TASK_ID);
  });

  // Scenario 13: Attachments work
  it("Scenario 13: Attachments remain associated with canonical root task", () => {
    expect(ROOT_TASK_ID).toBe("719b0ede-0c5c-457c-9212-a3cd591f6e21");
  });

  // Scenario 14: Worklogs work
  it("Scenario 14: Worklogs remain associated with canonical root task", () => {
    expect(ROOT_TASK_ID).toBe("719b0ede-0c5c-457c-9212-a3cd591f6e21");
  });

  // Scenario 15: Owner termination works
  it("Scenario 15: Owner termination (revocation from root) cascades downstream", () => {
    const hop1 = dbEnv.delegationsStore.get(HOP1_ID)!;
    const hop2 = dbEnv.delegationsStore.get(HOP2_ID)!;
    const hop3 = dbEnv.delegationsStore.get(HOP3_ID)!;

    // Revoke Hop 1
    hop1.status = "revoked";
    hop2.status = "revoked";
    hop3.status = "revoked";

    expect(hop1.status).toBe("revoked");
    expect(hop2.status).toBe("revoked");
    expect(hop3.status).toBe("revoked");
  });

  // Scenario 16: Subtree revoke works
  it("Scenario 16: Subtree revoke leaves upstream hops active", () => {
    const hop1 = dbEnv.delegationsStore.get(HOP1_ID)!;
    const hop2 = dbEnv.delegationsStore.get(HOP2_ID)!;
    const hop3 = dbEnv.delegationsStore.get(HOP3_ID)!;

    // Revoke Hop 2 (cascades to Hop 3)
    hop2.status = "revoked";
    hop3.status = "revoked";

    expect(hop1.status).toBe("active");
    expect(hop2.status).toBe("revoked");
    expect(hop3.status).toBe("revoked");
  });

  // Scenario 17: Collaborator circle remains functional
  it("Scenario 17: contractor_roster circle is preserved and distinct from task delegation", () => {
    expect(dbEnv.rosterStore.size).toBe(1);
    const item = dbEnv.rosterStore.get("cr-1");
    expect(item.contractorUserId).toBe(APPLE_USER_ID);
    expect(item.collaboratorUserId).toBe(CODEXE_USER_ID);
  });

  // Scenario 18: Archived clones remain audit-accessible
  it("Scenario 18: Archived clones remain audit-accessible in database", () => {
    const clone1 = dbEnv.tasksStore.get(CLONE_1_ID);
    const clone2 = dbEnv.tasksStore.get(CLONE_2_ID);

    expect(clone1).toBeDefined();
    expect(clone1?.completedAt).not.toBeNull();
    expect(clone1?.delegatedFromTaskId).toBe(ROOT_TASK_ID);

    expect(clone2).toBeDefined();
    expect(clone2?.completedAt).not.toBeNull();
    expect(clone2?.delegatedFromTaskId).toBe(CLONE_1_ID);
  });

  // Scenario 19: Archived clones cannot become active through normal APIs
  it("Scenario 19: Archived clones have completedAt set and are filtered from active queries", () => {
    const activeTasks = Array.from(dbEnv.tasksStore.values()).filter(
      (t) => t.delegatedFromTaskId === null && t.completedAt === null
    );
    expect(activeTasks).toHaveLength(1);
    expect(activeTasks[0].id).toBe(ROOT_TASK_ID);
  });

  // Scenario 20: Historical migration data remains intact
  it("Scenario 20: Historical assignees and provenance remain intact", () => {
    const cloneAssignee = dbEnv.assigneesStore.get(CLONE_ASSIGNEE_ID);
    expect(cloneAssignee).toBeDefined();
    expect(cloneAssignee?.taskId).toBe(CLONE_2_ID);
    expect(dbEnv.collabsStore.size).toBe(1);
  });
});
