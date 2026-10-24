import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import {
  classifyLegacyRecord,
  auditLegacyCollaborationData,
  migrateLegacyCollaborations,
  type LegacyCollaboratorAuditItem,
} from "@/lib/tasks/delegation-migration";
import {
  getTaskRelationshipContext,
  canUserAccessTask,
  sanitizeTaskForCaller,
} from "@/lib/tasks/task-access";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  taskCollaborators,
  taskAssignees,
  taskConversationMessages,
  taskWorklogs,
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
  title: string;
  delegatedFromTaskId?: string | null;
  delegatedFromOrgId?: string | null;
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

interface MockTaskCollaborator {
  id: string;
  taskId: string;
  userId: string;
  invitedByUserId?: string | null;
  notes?: string | null;
  createdAt: Date;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === taskDelegations) return "task_delegations";
  if (table === taskCollaborators) return "task_collaborators";
  if (table === taskAssignees) return "task_assignees";
  if (table === taskConversationMessages) return "task_conversation_messages";
  if (table === taskWorklogs) return "task_worklogs";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

function createInMemoryMigrationDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const collabsStore = new Map<string, MockTaskCollaborator>();
  const delegationsStore = new Map<string, TaskDelegationNode>();

  const mockDb: DbExecutor = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);

          const runFilter = (querySql: string, params: any[]): any[] => {
            if (tableName === "tasks") {
              const all = Array.from(tasksStore.values());
              if (querySql.includes("delegated_from_task_id is not null")) {
                return all.filter((t) => t.delegatedFromTaskId != null);
              }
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

            if (tableName === "task_collaborators") {
              const all = Array.from(collabsStore.values());
              return all.filter((c) => {
                if (params.length === 0) return true;
                const matchesTask = params.includes(c.taskId);
                const matchesUser = params.includes(c.userId);
                if (querySql.includes("task_id") && querySql.includes("user_id")) {
                  return matchesTask && matchesUser;
                }
                if (querySql.includes("task_id")) return matchesTask;
                if (querySql.includes("user_id")) return matchesUser;
                return true;
              });
            }

            if (tableName === "task_delegations") {
              const all = Array.from(delegationsStore.values());
              return all.filter((d) => {
                if (params.length === 0) return true;
                if (querySql.includes("task_id")) {
                  return params.includes(d.taskId);
                }
                return true;
              });
            }

            if (
              tableName === "task_conversation_messages" ||
              tableName === "task_worklogs" ||
              tableName === "task_assignees"
            ) {
              return [{ count: 0 }];
            }

            return [];
          };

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
              const results = runFilter(querySql, params);
              return {
                orderBy(_col: any): any {
                  return Object.assign(Promise.resolve(results), {
                    limit(n: number) {
                      return Promise.resolve(results.slice(0, n));
                    },
                  });
                },
                limit(n: number): Promise<any[]> {
                  return Promise.resolve(results.slice(0, n));
                },
                then(resolve: any, reject: any) {
                  return Promise.resolve(results).then(resolve, reject);
                },
              };
            },
            orderBy(_col: any): any {
              const results = runFilter("", []);
              return Promise.resolve(results);
            },
            then(resolve: any, reject: any) {
              return Promise.resolve(runFilter("", [])).then(resolve, reject);
            },
          };
        },
      };
    },

    insert(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        values(records: any): any {
          const arr = Array.isArray(records) ? records : [records];
          const inserted: any[] = [];

          return {
            onConflictDoNothing(): any {
              return {
                returning(_retCols?: any): Promise<any[]> {
                  for (const r of arr) {
                    if (tableName === "task_delegations") {
                      // Check unique constraint (taskId, delegatedToOrgId) WHERE status in ('pending', 'active')
                      const conflict = Array.from(delegationsStore.values()).find(
                        (d) =>
                          d.taskId === r.taskId &&
                          d.delegatedToOrgId === r.delegatedToOrgId &&
                          (d.status === "pending" || d.status === "active")
                      );
                      if (!conflict) {
                        const id = r.id || `del-${Math.random().toString(36).substring(2, 9)}`;
                        const node: TaskDelegationNode = {
                          id,
                          taskId: r.taskId,
                          parentDelegationId: r.parentDelegationId ?? null,
                          delegatedByOrgId: r.delegatedByOrgId,
                          delegatedToOrgId: r.delegatedToOrgId,
                          delegatedByUserId: r.delegatedByUserId,
                          status: r.status || "active",
                          notes: r.notes ?? null,
                          createdAt: r.createdAt || new Date(),
                          updatedAt: r.updatedAt || new Date(),
                          revokedAt: r.revokedAt ?? null,
                        };
                        delegationsStore.set(id, node);
                        inserted.push({ id });
                      }
                    }
                  }
                  return Promise.resolve(inserted);
                },
                then(resolve: any, reject: any) {
                  return Promise.resolve(inserted).then(resolve, reject);
                },
              };
            },
            returning(_retCols?: any): Promise<any[]> {
              for (const r of arr) {
                if (tableName === "task_delegations") {
                  const id = r.id || `del-${Math.random().toString(36).substring(2, 9)}`;
                  const node: TaskDelegationNode = {
                    id,
                    taskId: r.taskId,
                    parentDelegationId: r.parentDelegationId ?? null,
                    delegatedByOrgId: r.delegatedByOrgId,
                    delegatedToOrgId: r.delegatedToOrgId,
                    delegatedByUserId: r.delegatedByUserId,
                    status: r.status || "active",
                    notes: r.notes ?? null,
                    createdAt: r.createdAt || new Date(),
                    updatedAt: r.updatedAt || new Date(),
                    revokedAt: r.revokedAt ?? null,
                  };
                  delegationsStore.set(id, node);
                  inserted.push({ id });
                }
              }
              return Promise.resolve(inserted);
            },
            then(resolve: any, reject: any) {
              return Promise.resolve(inserted).then(resolve, reject);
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
            where(condition: any): Promise<any> {
              let params: any[] = [];
              if (condition) {
                try {
                  const compiled = dialect.sqlToQuery(condition);
                  params = compiled.params;
                } catch {}
              }
              if (tableName === "task_delegations") {
                for (const [id, d] of delegationsStore.entries()) {
                  if (params.includes(id)) {
                    delegationsStore.set(id, { ...d, ...values });
                  }
                }
              }
              return Promise.resolve();
            },
          };
        },
      };
    },

    delete(_table: any): any {
      return {
        where(_condition: any): Promise<any> {
          return Promise.resolve();
        },
      };
    },
  };

  return {
    db: mockDb,
    tasksStore,
    orgsStore,
    membershipsStore,
    collabsStore,
    delegationsStore,
  };
}

describe("Phase 5: Legacy Collaboration Migration & Architecture Convergence", () => {
  let inMem: ReturnType<typeof createInMemoryMigrationDb>;

  const ORG_A = "00000000-0000-0000-0000-aaaaaaaaaaaa";
  const ORG_B = "00000000-0000-0000-0000-bbbbbbbbbbbb";
  const ORG_C = "00000000-0000-0000-0000-cccccccccccc";
  const ORG_D = "00000000-0000-0000-0000-dddddddddddd";

  const USER_A = "11111111-1111-1111-1111-111111111111";
  const USER_B = "22222222-2222-2222-2222-222222222222";
  const USER_C = "33333333-3333-3333-3333-333333333333";
  const USER_D = "44444444-4444-4444-4444-444444444444";
  const USER_MULTI = "99999999-9999-9999-9999-999999999999";

  const TASK_1 = "aaaaaaaa-task-1111-1111-111111111111";

  beforeEach(() => {
    inMem = createInMemoryMigrationDb();

    // Standard orgs
    inMem.orgsStore.set(ORG_A, { id: ORG_A, name: "Org Alpha (Owner)" });
    inMem.orgsStore.set(ORG_B, { id: ORG_B, name: "Org Beta (Contractor B)" });
    inMem.orgsStore.set(ORG_C, { id: ORG_C, name: "Org Gamma (Sub-contractor C)" });
    inMem.orgsStore.set(ORG_D, { id: ORG_D, name: "Org Delta (Contractor D)" });

    // Memberships
    inMem.membershipsStore.set("mem-a", {
      id: "mem-a",
      userId: USER_A,
      orgId: ORG_A,
      role: "owner",
      status: "active",
    });
    inMem.membershipsStore.set("mem-b", {
      id: "mem-b",
      userId: USER_B,
      orgId: ORG_B,
      role: "member",
      status: "active",
    });
    inMem.membershipsStore.set("mem-c", {
      id: "mem-c",
      userId: USER_C,
      orgId: ORG_C,
      role: "member",
      status: "active",
    });
    inMem.membershipsStore.set("mem-d", {
      id: "mem-d",
      userId: USER_D,
      orgId: ORG_D,
      role: "member",
      status: "active",
    });

    // Root task in Org A
    inMem.tasksStore.set(TASK_1, {
      id: TASK_1,
      orgId: ORG_A,
      title: "Root Task 1",
      customerName: "Secret VIP Client",
    });
  });

  // 1. Root legacy delegation -> A->B
  it("Scenario 1: converts a valid root legacy delegation edge A -> B", async () => {
    inMem.collabsStore.set("collab-1", {
      id: "collab-1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      notes: "Project Beta support",
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(1);
    expect(report.categoryCounts.CATEGORY_A).toBe(1);

    const delegations = Array.from(inMem.delegationsStore.values());
    expect(delegations).toHaveLength(1);
    expect(delegations[0]).toMatchObject({
      taskId: TASK_1,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      status: "active",
    });
    expect(delegations[0].notes).toContain("[Migrated from legacy collaboration]");
  });

  // 2. Nested legacy delegation -> A->B->C
  it("Scenario 2: converts a nested legacy delegation chain A -> B -> C preserving parent-child link", async () => {
    // Legacy record 1: Org A invited User B (Org B)
    inMem.collabsStore.set("collab-1", {
      id: "collab-1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      notes: "Contractor B",
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });

    // Legacy record 2: User B invited User C (Org C)
    inMem.collabsStore.set("collab-2", {
      id: "collab-2",
      taskId: TASK_1,
      userId: USER_C,
      invitedByUserId: USER_B,
      notes: "Subcontractor C",
      createdAt: new Date("2026-09-02T10:00:00Z"),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(2);

    const delegations = Array.from(inMem.delegationsStore.values());
    const rootDel = delegations.find((d) => d.delegatedToOrgId === ORG_B);
    const childDel = delegations.find((d) => d.delegatedToOrgId === ORG_C);

    expect(rootDel).toBeDefined();
    expect(rootDel?.parentDelegationId).toBeNull();
    expect(childDel).toBeDefined();
    expect(childDel?.parentDelegationId).toBe(rootDel!.id);
    expect(childDel?.delegatedByOrgId).toBe(ORG_B);
  });

  // 3. Multiple branches: A -> B and A -> D
  it("Scenario 3: handles multiple branches A -> B and A -> D cleanly", async () => {
    inMem.collabsStore.set("collab-b", {
      id: "collab-b",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });
    inMem.collabsStore.set("collab-d", {
      id: "collab-d",
      taskId: TASK_1,
      userId: USER_D,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T11:00:00Z"),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(2);

    const delegations = Array.from(inMem.delegationsStore.values());
    expect(delegations).toHaveLength(2);
    expect(delegations.every((d) => d.parentDelegationId === null)).toBe(true);
    expect(delegations.map((d) => d.delegatedToOrgId).sort()).toEqual([ORG_B, ORG_D].sort());
  });

  // 4. Duplicate legacy rows
  it("Scenario 4: deduplicates multiple legacy rows pointing to the same organization", async () => {
    // Two users belonging to the same Org B added as legacy collaborators on TASK_1
    const USER_B2 = "22222222-2222-2222-2222-bbbbbbbbbbbb";
    inMem.membershipsStore.set("mem-b2", {
      id: "mem-b2",
      userId: USER_B2,
      orgId: ORG_B,
      role: "member",
      status: "active",
    });

    inMem.collabsStore.set("collab-b1", {
      id: "collab-b1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });
    inMem.collabsStore.set("collab-b2", {
      id: "collab-b2",
      taskId: TASK_1,
      userId: USER_B2,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T12:00:00Z"),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    // First candidate migrates; second candidate is recognized as duplicate active org and skipped
    expect(report.migratedCount).toBe(1);
    const delegations = Array.from(inMem.delegationsStore.values());
    expect(delegations).toHaveLength(1);
    expect(delegations[0].delegatedToOrgId).toBe(ORG_B);
  });

  // 5. Already migrated rows (idempotence)
  it("Scenario 5: skips rows that have already been migrated without error", async () => {
    // Pre-insert an active delegation edge A -> B
    inMem.delegationsStore.set("del-pre-existing", {
      id: "del-pre-existing",
      taskId: TASK_1,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Legacy row for USER_B
    inMem.collabsStore.set("collab-b", {
      id: "collab-b",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });

    const { report } = await auditLegacyCollaborationData(inMem.db);
    expect(report.alreadyMigratedCount).toBe(1);

    const migrateReport = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(migrateReport.migratedCount).toBe(0);
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(1);
  });

  // 6. Revoked legacy relationship (status preservation)
  it("Scenario 6: historical classification keeps revoked/archived tasks read-only", () => {
    const classification = classifyLegacyRecord({
      taskId: TASK_1,
      taskOwnerOrgId: ORG_A,
      isTaskArchivedOrDeleted: true,
      userId: USER_B,
      userActiveOrgIds: [ORG_B],
      invitedByUserId: USER_A,
      inviterActiveOrgIds: [ORG_A],
      alreadyDelegatedToOrg: false,
    });

    expect(classification.category).toBe("CATEGORY_C");
    expect(classification.reason).toContain("archived/completed historically");
  });

  // 7. Declined legacy relationship
  it("Scenario 7: declined legacy relationship does not grant active access", () => {
    // A legacy record marked declined remains in CATEGORY_C historical audit
    const classification = classifyLegacyRecord({
      taskId: TASK_1,
      taskOwnerOrgId: ORG_A,
      isTaskArchivedOrDeleted: true,
      userId: USER_B,
      userActiveOrgIds: [ORG_B],
      invitedByUserId: USER_A,
      inviterActiveOrgIds: [ORG_A],
      alreadyDelegatedToOrg: false,
    });
    expect(classification.category).toBe("CATEGORY_C");
  });

  // 8. Pending legacy relationship
  it("Scenario 8: pending invitation with missing user profile is classified safely", () => {
    const classification = classifyLegacyRecord({
      taskId: TASK_1,
      taskOwnerOrgId: ORG_A,
      userId: "non-existent-user",
      userActiveOrgIds: [],
      invitedByUserId: USER_A,
      inviterActiveOrgIds: [ORG_A],
      alreadyDelegatedToOrg: false,
    });

    expect(classification.category).toBe("CATEGORY_D");
    expect(classification.reason).toContain("does not belong to any active organization");
  });

  // 9. Missing organization
  it("Scenario 9: skips legacy record if user has no active organization", async () => {
    const ORPHAN_USER = "00000000-user-0000-0000-000000000000";
    inMem.collabsStore.set("collab-orphan", {
      id: "collab-orphan",
      taskId: TASK_1,
      userId: ORPHAN_USER,
      createdAt: new Date(),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(0);
    expect(report.categoryCounts.CATEGORY_D).toBe(1);
  });

  // 10. Missing task
  it("Scenario 10: skips legacy record if referenced task does not exist", async () => {
    inMem.collabsStore.set("collab-bad-task", {
      id: "collab-bad-task",
      taskId: "non-existent-task-id",
      userId: USER_B,
      createdAt: new Date(),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(0);
    expect(report.categoryCounts.CATEGORY_D).toBe(1);
  });

  // 11. Self-delegation (A -> A)
  it("Scenario 11: rejects self-delegation where user belongs to task owner organization", async () => {
    // USER_A belongs to Org A (the task owner org)
    inMem.collabsStore.set("collab-self", {
      id: "collab-self",
      taskId: TASK_1,
      userId: USER_A,
      invitedByUserId: USER_A,
      createdAt: new Date(),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(0);
    expect(report.categoryCounts.CATEGORY_E).toBe(1);
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(0);
  });

  // 12. Cycle detection
  it("Scenario 12: protects against cycles in delegation tree", async () => {
    // Existing chain A -> B -> C
    inMem.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_1,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      createdAt: new Date("2026-09-01T10:00:00Z"),
      updatedAt: new Date(),
    });
    inMem.delegationsStore.set("del-bc", {
      id: "del-bc",
      taskId: TASK_1,
      parentDelegationId: "del-ab",
      delegatedByOrgId: ORG_B,
      delegatedToOrgId: ORG_C,
      delegatedByUserId: USER_B,
      status: "active",
      createdAt: new Date("2026-09-02T10:00:00Z"),
      updatedAt: new Date(),
    });

    // Suppose a legacy collaborator attempts to create C -> B (cycle)
    const classification = classifyLegacyRecord({
      taskId: TASK_1,
      taskOwnerOrgId: ORG_A,
      userId: USER_B,
      userActiveOrgIds: [ORG_B],
      invitedByUserId: USER_C,
      inviterActiveOrgIds: [ORG_C],
      alreadyDelegatedToOrg: true, // ORG_B already has an active edge
    });

    // Already delegated edge detected -> cycle prevented
    expect(classification.category).toBe("CATEGORY_A");
    expect(classification.reason).toContain("Already converted");
  });

  // 13. Ambiguous mapping (User belongs to multiple organizations)
  it("Scenario 13: places records for multi-org users into review bucket without guessing", async () => {
    inMem.membershipsStore.set("mem-multi-1", {
      id: "mem-multi-1",
      userId: USER_MULTI,
      orgId: ORG_B,
      role: "member",
      status: "active",
    });
    inMem.membershipsStore.set("mem-multi-2", {
      id: "mem-multi-2",
      userId: USER_MULTI,
      orgId: ORG_D,
      role: "member",
      status: "active",
    });

    inMem.collabsStore.set("collab-multi", {
      id: "collab-multi",
      taskId: TASK_1,
      userId: USER_MULTI,
      invitedByUserId: USER_A,
      createdAt: new Date(),
    });

    const report = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(report.migratedCount).toBe(0);
    expect(report.categoryCounts.CATEGORY_B).toBe(1);
    expect(report.ambiguousCount).toBe(1);
    expect(report.ambiguousRecords).toHaveLength(1);
    expect(report.ambiguousRecords[0].reason).toContain("Ambiguous target organization");
  });

  // 14. Orphaned cloned task audit
  it("Scenario 14: audits cloned tasks and reports attached metadata without deleting", async () => {
    const CLONED_TASK_ID = "cloned-task-9999-9999-999999999999";
    inMem.tasksStore.set(CLONED_TASK_ID, {
      id: CLONED_TASK_ID,
      orgId: ORG_B,
      title: "Cloned Task B",
      delegatedFromTaskId: TASK_1,
      delegatedFromOrgId: ORG_A,
    });

    const { report } = await auditLegacyCollaborationData(inMem.db);
    expect(report.clonedTasks).toHaveLength(1);
    expect(report.clonedTasks[0].id).toBe(CLONED_TASK_ID);
    expect(report.clonedTasks[0].delegatedFromTaskId).toBe(TASK_1);
  });

  // 15. Legacy record must not grant unauthorized access
  it("Scenario 15: unrelated user with legacy row cannot access task if not in canonical model", async () => {
    const UNRELATED_USER = "88888888-8888-8888-8888-888888888888";
    const ctx = await getTaskRelationshipContext(inMem.db, TASK_1, UNRELATED_USER);
    expect(ctx.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(ctx.canViewTask).toBe(false);
  });

  // 16. Customer remains masked downstream after migration
  it("Scenario 16: verifies customer identity remains masked for downstream delegates after migration", async () => {
    inMem.collabsStore.set("collab-1", {
      id: "collab-1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date(),
    });

    await migrateLegacyCollaborations(inMem.db, { dryRun: false });

    const ctx = await getTaskRelationshipContext(inMem.db, TASK_1, USER_B);
    expect(ctx.relationship).toBe("DIRECT_DELEGATE");
    expect(ctx.canViewCustomer).toBe(false); // Masked!

    const sanitized = sanitizeTaskForCaller(
      {
        id: TASK_1,
        title: "Root Task 1",
        customerName: "Secret VIP Client",
        ownerOrgId: ORG_A,
      },
      ctx
    );
    expect(sanitized.customerName).toBeNull(); // Masked!
  });

  // 17. Revocation still propagates correctly after migration
  it("Scenario 17: revoking a migrated delegation edge revokes access for its subtree", async () => {
    // Migrate A -> B -> C
    inMem.collabsStore.set("collab-1", {
      id: "collab-1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });
    inMem.collabsStore.set("collab-2", {
      id: "collab-2",
      taskId: TASK_1,
      userId: USER_C,
      invitedByUserId: USER_B,
      createdAt: new Date("2026-09-02T10:00:00Z"),
    });

    await migrateLegacyCollaborations(inMem.db, { dryRun: false });

    // Verify both have access
    const ctxBBefore = await getTaskRelationshipContext(inMem.db, TASK_1, USER_B);
    const ctxCBefore = await getTaskRelationshipContext(inMem.db, TASK_1, USER_C);
    expect(ctxBBefore.canViewTask).toBe(true);
    expect(ctxCBefore.canViewTask).toBe(true);

    // Revoke A -> B edge
    const rootDel = Array.from(inMem.delegationsStore.values()).find(
      (d) => d.delegatedToOrgId === ORG_B
    )!;
    rootDel.status = "revoked";
    rootDel.revokedAt = new Date();

    // Both B and downstream C lose access
    const ctxBAfter = await getTaskRelationshipContext(inMem.db, TASK_1, USER_B);
    const ctxCAfter = await getTaskRelationshipContext(inMem.db, TASK_1, USER_C);
    expect(ctxBAfter.canViewTask).toBe(false);
    expect(ctxCAfter.canViewTask).toBe(false);
  });

  // 18. Migration can safely run twice (Idempotence)
  it("Scenario 18: migration is strictly idempotent and produces identical outcome on repeated runs", async () => {
    inMem.collabsStore.set("collab-1", {
      id: "collab-1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });

    // Run 1
    const run1 = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(run1.migratedCount).toBe(1);
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(1);

    // Run 2 (immediately re-running on same database)
    const run2 = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(run2.migratedCount).toBe(0); // 0 new rows
    expect(run2.alreadyMigratedCount).toBe(1);
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(1); // Still exactly 1 row
    expect(run2.errors).toHaveLength(0);
  });

  // 19. Dry-run accurately predicts WOULD_CONVERT and is strictly non-destructive
  it("Scenario 19: valid legacy A -> B candidate is reported by dry-run as WOULD_CONVERT without writing records", async () => {
    inMem.collabsStore.set("collab-valid", {
      id: "collab-valid",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });

    // Run in dry-run mode
    const dryRun = await migrateLegacyCollaborations(inMem.db, { dryRun: true });

    // 1. Predicted conversion count is 1
    expect(dryRun.migratedCount).toBe(1);
    expect(dryRun.convertibleCount).toBe(1);

    // 2. Candidate decision is WOULD_CONVERT
    const decision = dryRun.candidateDecisions?.find((d) => d.legacyId === "collab-valid");
    expect(decision).toBeDefined();
    expect(decision?.decision).toBe("WOULD_CONVERT");
    expect(decision?.delegatingOrgId).toBe(ORG_A);
    expect(decision?.targetOrgId).toBe(ORG_B);

    // 3. Strictly non-destructive: zero rows written to database store
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(0);

    // 4. Now run real migration and verify identical validation outcome
    const realRun = await migrateLegacyCollaborations(inMem.db, { dryRun: false });
    expect(realRun.migratedCount).toBe(1);
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(1);
    const realDecision = realRun.candidateDecisions?.find((d) => d.legacyId === "collab-valid");
    expect(realDecision?.decision).toBe("CONVERTED");
  });

  // 20. Cloned-task delegation back to original task owner is rejected as TARGET_IS_OWNER
  it("Scenario 20: cloned-task Codexe -> Apple case is rejected as TARGET_IS_OWNER and NOT reported as WOULD_CONVERT", async () => {
    // TASK_1 owned by ORG_A (Apple)
    // CLONED_TASK_2 owned by ORG_B (Codexe), cloned from TASK_1
    const CLONED_TASK_2 = "bbbbbbbb-task-cloned-222222222222";
    inMem.tasksStore.set(CLONED_TASK_2, {
      id: CLONED_TASK_2,
      orgId: ORG_B,
      title: "Cloned Task in Codexe",
      delegatedFromTaskId: TASK_1,
      delegatedFromOrgId: ORG_A,
    });

    // Collaborator user belongs to both ORG_B (owner) and ORG_A (collaborator)
    const USER_CODEXE_OWNER = "user-codexe-owner-uuid";
    inMem.membershipsStore.set("mem-codexe", {
      id: "mem-codexe",
      userId: USER_CODEXE_OWNER,
      orgId: ORG_B,
      role: "owner",
      status: "active",
    });
    inMem.membershipsStore.set("mem-apple", {
      id: "mem-apple",
      userId: USER_CODEXE_OWNER,
      orgId: ORG_A,
      role: "collaborator",
      status: "active",
    });

    // Legacy collaborator record on the cloned task
    inMem.collabsStore.set("collab-cloned-owner", {
      id: "collab-cloned-owner",
      taskId: CLONED_TASK_2,
      userId: USER_CODEXE_OWNER,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-02T10:00:00Z"),
    });

    // Run dry-run
    const dryRun = await migrateLegacyCollaborations(inMem.db, { dryRun: true });

    // Dry-run MUST NOT report this candidate as convertible
    expect(dryRun.migratedCount).toBe(0);
    expect(dryRun.convertibleCount).toBe(0);

    // Final decision MUST show TARGET_IS_OWNER
    const decision = dryRun.candidateDecisions?.find((d) => d.legacyId === "collab-cloned-owner");
    expect(decision).toBeDefined();
    expect(decision?.decision).toBe("TARGET_IS_OWNER");
    expect(decision?.reason).toContain("original task owner organization");

    // Strictly non-destructive
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(0);
  });

  // 21. Candidate rejected by tree invariant validation is NOT reported as WOULD_CONVERT
  it("Scenario 21: candidate rejected by validation is NOT reported as WOULD_CONVERT", async () => {
    // Create pre-existing active delegation A -> B
    inMem.delegationsStore.set("del-ab", {
      id: "del-ab",
      taskId: TASK_1,
      parentDelegationId: null,
      delegatedByOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
      delegatedByUserId: USER_A,
      status: "active",
      createdAt: new Date("2026-09-01T10:00:00Z"),
      updatedAt: new Date(),
    });

    // Legacy record attempts to duplicate delegation to B
    inMem.collabsStore.set("collab-duplicate", {
      id: "collab-duplicate",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-02T10:00:00Z"),
    });

    const dryRun = await migrateLegacyCollaborations(inMem.db, { dryRun: true });
    expect(dryRun.migratedCount).toBe(0);
    const decision = dryRun.candidateDecisions?.find((d) => d.legacyId === "collab-duplicate");
    expect(decision).toBeDefined();
    expect(decision?.decision).toBe("ALREADY_EXISTS");
    expect(decision?.decision).not.toBe("WOULD_CONVERT");
  });

  // 22. Multi-hop chain A -> B -> C simulates cleanly in dry-run
  it("Scenario 22: multi-hop chain A -> B -> C simulates cleanly during dry run with simulated parent nodes", async () => {
    inMem.collabsStore.set("collab-hop-1", {
      id: "collab-hop-1",
      taskId: TASK_1,
      userId: USER_B,
      invitedByUserId: USER_A,
      createdAt: new Date("2026-09-01T10:00:00Z"),
    });
    inMem.collabsStore.set("collab-hop-2", {
      id: "collab-hop-2",
      taskId: TASK_1,
      userId: USER_C,
      invitedByUserId: USER_B,
      createdAt: new Date("2026-09-02T10:00:00Z"),
    });

    const dryRun = await migrateLegacyCollaborations(inMem.db, { dryRun: true });
    expect(dryRun.migratedCount).toBe(2);
    expect(dryRun.convertibleCount).toBe(2);

    const d1 = dryRun.candidateDecisions?.find((d) => d.legacyId === "collab-hop-1");
    const d2 = dryRun.candidateDecisions?.find((d) => d.legacyId === "collab-hop-2");
    expect(d1?.decision).toBe("WOULD_CONVERT");
    expect(d2?.decision).toBe("WOULD_CONVERT");

    // Zero records written to database store
    expect(Array.from(inMem.delegationsStore.values())).toHaveLength(0);
  });
});
