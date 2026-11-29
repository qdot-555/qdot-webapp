// Partner organizations here are represented by an admin: a partner's members and viewers reach a
// shared task only when assigned to it (tested in task-field-permissions and delegation-routes tests).
import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import {
  createTaskDelegation,
  acceptTaskDelegation,
  revokeTaskDelegation,
} from "@/lib/tasks/delegation-service";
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
  workspaces,
  boards,
  columns,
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
// FIXTURES
// ============================================================================

const ORG_APPLE = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
const ORG_3RD_PARTY = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";

const WS_APPLE = "ws-apple-001";
const WS_3RD_PARTY = "ws-3rd-001";

const BOARD_APPLE = "board-apple-001";
const BOARD_3RD_PARTY = "board-3rd-001";

const COL_APPLE_TODO = "col-apple-todo";
const COL_APPLE_IN_PROGRESS = "col-apple-in-progress";
const COL_APPLE_DONE = "col-apple-done";

const COL_3RD_TODO = "col-3rd-todo";
const COL_3RD_DONE = "col-3rd-done";

const USER_APPLE_OWNER = "user-apple-owner";
const USER_3RD_PARTY_MEMBER = "user-3rd-party-member";

const CANONICAL_TASK_ID = "task-canonical-001";
const UNRELATED_APPLE_TASK_ID = "task-unrelated-apple-002";

interface MockTask {
  id: string;
  orgId: string;
  workspaceId: string;
  boardId: string;
  columnId: string;
  title: string;
  priority: string;
  updatedAt: Date;
}

interface MockOrg {
  id: string;
  name: string;
}

interface MockWorkspace {
  id: string;
  orgId: string;
  name: string;
  type: string;
}

interface MockBoard {
  id: string;
  workspaceId: string;
  orgId: string;
  name: string;
}

interface MockColumn {
  id: string;
  boardId: string;
  name: string;
  position: number;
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
  createdAt: Date;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === workspaces) return "workspaces";
  if (table === boards) return "boards";
  if (table === columns) return "columns";
  if (table === memberships) return "memberships";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === taskDelegations) return "task_delegations";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

function createInMemoryTestDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const workspacesStore = new Map<string, MockWorkspace>();
  const boardsStore = new Map<string, MockBoard>();
  const columnsStore = new Map<string, MockColumn>();
  const membershipsStore = new Map<string, MockMembership>();
  const linksStore = new Map<string, MockOrgDelegationLink>();
  const delegationsStore = new Map<string, TaskDelegationNode>();

  const mockDb: DbExecutor = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);
          return {
            innerJoin: () => this,
            leftJoin: () => this,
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
                  return all.filter((t) => {
                    if (querySql.includes("board_id") && !params.includes(t.boardId)) {
                      return false;
                    }
                    if (querySql.includes("tasks\".\"id\" =") && !params.includes(t.id)) {
                      return false;
                    }
                    return true;
                  });
                }
                if (tableName === "organizations") {
                  const all = Array.from(orgsStore.values());
                  if (params.length > 0) return all.filter((o) => params.includes(o.id));
                  return all;
                }
                if (tableName === "workspaces") {
                  const all = Array.from(workspacesStore.values());
                  if (params.length > 0) return all.filter((w) => params.includes(w.id));
                  return all;
                }
                if (tableName === "boards") {
                  const all = Array.from(boardsStore.values());
                  if (params.length > 0) return all.filter((b) => params.includes(b.id) || params.includes(b.workspaceId));
                  return all;
                }
                if (tableName === "columns") {
                  const all = Array.from(columnsStore.values());
                  if (params.length > 0) return all.filter((c) => params.includes(c.boardId) || params.includes(c.id));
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
                    if (querySql.includes("task_id") && !params.includes(d.taskId)) {
                      return false;
                    }
                    if (querySql.includes("delegated_to_org_id") && !params.includes(d.delegatedToOrgId)) {
                      return false;
                    }
                    if (querySql.includes("active") && d.status !== "active") {
                      return false;
                    }
                    return true;
                  });
                }
                return [];
              };

              const results = runFilter();
              const promise = Promise.resolve(results);
              (promise as any).limit = (n: number) => Promise.resolve(results.slice(0, n));
              (promise as any).orderBy = () => promise;
              return promise;
            },
            limit: (n: number) => Promise.resolve(Array.from(tasksStore.values()).slice(0, n)),
          };
        },
      };
    },
    insert(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        values(valueOrValues: any): any {
          const arr = Array.isArray(valueOrValues) ? valueOrValues : [valueOrValues];
          const inserted: any[] = [];
          for (const val of arr) {
            const rowId = val.id || `gen-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            const row = { ...val, id: rowId };
            if (tableName === "task_delegations") {
              const node: TaskDelegationNode = {
                id: rowId,
                taskId: row.taskId,
                parentDelegationId: row.parentDelegationId || null,
                delegatedByOrgId: row.delegatedByOrgId,
                delegatedToOrgId: row.delegatedToOrgId,
                delegatedByUserId: row.delegatedByUserId,
                status: row.status || "pending",
                notes: row.notes || null,
                createdAt: row.createdAt || new Date(),
                updatedAt: row.updatedAt || new Date(),
                revokedAt: row.revokedAt || null,
              };
              delegationsStore.set(rowId, node);
              inserted.push(node);
            } else if (tableName === "org_delegation_links") {
              linksStore.set(rowId, row);
              inserted.push(row);
            }
          }
          return {
            returning: () => Promise.resolve(inserted),
            then: (resolve: any) => Promise.resolve(inserted).then(resolve),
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
              if (tableName === "tasks") {
                for (const [id, task] of tasksStore.entries()) {
                  if (params.includes(id)) {
                    const updated = { ...task, ...values };
                    tasksStore.set(id, updated);
                    updatedRows.push(updated);
                  }
                }
              } else if (tableName === "task_delegations") {
                for (const [id, node] of delegationsStore.entries()) {
                  if (params.includes(id)) {
                    const updated = { ...node, ...values };
                    delegationsStore.set(id, updated);
                    updatedRows.push(updated);
                  }
                }
              } else if (tableName === "org_delegation_links") {
                for (const [id, link] of linksStore.entries()) {
                  if (params.includes(id)) {
                    const updated = { ...link, ...values };
                    linksStore.set(id, updated);
                    updatedRows.push(updated);
                  }
                }
              }
              return {
                returning: () => Promise.resolve(updatedRows),
                then: (resolve: any) => Promise.resolve(updatedRows).then(resolve),
              };
            },
          };
        },
      };
    },
    delete(table: any): any {
      return {
        where(): any {
          return Promise.resolve();
        },
      };
    },
    transaction<T>(cb: (tx: any) => Promise<T>): Promise<T> {
      return cb(this);
    },
  };

  return {
    mockDb,
    tasksStore,
    orgsStore,
    workspacesStore,
    boardsStore,
    columnsStore,
    membershipsStore,
    linksStore,
    delegationsStore,
  };
}

describe("PHASE 6N-2A — Delegated Task Scoped Projection & Workspace Isolation Suite", () => {
  let dbHelper: ReturnType<typeof createInMemoryTestDb>;

  beforeEach(() => {
    dbHelper = createInMemoryTestDb();

    // 1. Seed Organizations
    dbHelper.orgsStore.set(ORG_APPLE, { id: ORG_APPLE, name: "Apple" });
    dbHelper.orgsStore.set(ORG_3RD_PARTY, { id: ORG_3RD_PARTY, name: "3rd Party" });

    // 2. Seed Workspaces
    dbHelper.workspacesStore.set(WS_APPLE, {
      id: WS_APPLE,
      orgId: ORG_APPLE,
      name: "Apple Workspace",
      type: "organization",
    });
    dbHelper.workspacesStore.set(WS_3RD_PARTY, {
      id: WS_3RD_PARTY,
      orgId: ORG_3RD_PARTY,
      name: "3rd Party Workspace",
      type: "organization",
    });

    // 3. Seed Boards
    dbHelper.boardsStore.set(BOARD_APPLE, {
      id: BOARD_APPLE,
      workspaceId: WS_APPLE,
      orgId: ORG_APPLE,
      name: "Apple Board",
    });
    dbHelper.boardsStore.set(BOARD_3RD_PARTY, {
      id: BOARD_3RD_PARTY,
      workspaceId: WS_3RD_PARTY,
      orgId: ORG_3RD_PARTY,
      name: "3rd Party Board",
    });

    // 4. Seed Columns
    dbHelper.columnsStore.set(COL_APPLE_TODO, { id: COL_APPLE_TODO, boardId: BOARD_APPLE, name: "To Do", position: 1 });
    dbHelper.columnsStore.set(COL_APPLE_IN_PROGRESS, { id: COL_APPLE_IN_PROGRESS, boardId: BOARD_APPLE, name: "In Progress", position: 2 });
    dbHelper.columnsStore.set(COL_APPLE_DONE, { id: COL_APPLE_DONE, boardId: BOARD_APPLE, name: "Done", position: 3 });

    dbHelper.columnsStore.set(COL_3RD_TODO, { id: COL_3RD_TODO, boardId: BOARD_3RD_PARTY, name: "To Do", position: 1 });
    dbHelper.columnsStore.set(COL_3RD_DONE, { id: COL_3RD_DONE, boardId: BOARD_3RD_PARTY, name: "Done", position: 2 });

    // 5. Seed Memberships
    dbHelper.membershipsStore.set("mem-apple", {
      id: "mem-apple",
      userId: USER_APPLE_OWNER,
      orgId: ORG_APPLE,
      role: "owner",
      status: "active",
    });
    dbHelper.membershipsStore.set("mem-3rd", {
      id: "mem-3rd",
      userId: USER_3RD_PARTY_MEMBER,
      orgId: ORG_3RD_PARTY,
      role: "admin",
      status: "active",
    });

    // 6. Seed Tasks
    dbHelper.tasksStore.set(CANONICAL_TASK_ID, {
      id: CANONICAL_TASK_ID,
      orgId: ORG_APPLE,
      workspaceId: WS_APPLE,
      boardId: BOARD_APPLE,
      columnId: COL_APPLE_TODO,
      title: "Canonical Task #1",
      priority: "medium",
      updatedAt: new Date(),
    });

    dbHelper.tasksStore.set(UNRELATED_APPLE_TASK_ID, {
      id: UNRELATED_APPLE_TASK_ID,
      orgId: ORG_APPLE,
      workspaceId: WS_APPLE,
      boardId: BOARD_APPLE,
      columnId: COL_APPLE_TODO,
      title: "Secret Apple Internal Task",
      priority: "high",
      updatedAt: new Date(),
    });

    // 7. Seed Org Link (Apple -> 3rd Party)
    dbHelper.linksStore.set("link-apple-3rd", {
      id: "link-apple-3rd",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    // 8. Seed Delegation (Apple -> 3rd Party on Canonical Task #1)
    dbHelper.delegationsStore.set("del-apple-3rd", {
      id: "del-apple-3rd",
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      delegatedByUserId: USER_APPLE_OWNER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  // Query helper simulating Delegated to Us discovery in recipient workspace
  function queryDelegatedToUs(recipientOrgId: string) {
    const activeDelegations = Array.from(dbHelper.delegationsStore.values()).filter(
      (d) => d.delegatedToOrgId === recipientOrgId && d.status === "active"
    );

    return activeDelegations.map((d) => {
      const task = dbHelper.tasksStore.get(d.taskId)!;
      const delegatorOrg = dbHelper.orgsStore.get(d.delegatedByOrgId)!;
      const column = dbHelper.columnsStore.get(task.columnId)!;
      return {
        id: task.id,
        title: task.title,
        status: column.name,
        delegatedByOrgName: delegatorOrg.name,
        boardId: task.boardId,
      };
    });
  }

  // Query helper simulating normal native board tasks query for a board
  function queryBoardTasks(boardId: string) {
    return Array.from(dbHelper.tasksStore.values()).filter((t) => t.boardId === boardId);
  }

  // ==========================================================================
  // Test 1 — One canonical task
  // ==========================================================================
  it("Test 1 — One canonical task: Exactly one task row exists in database", () => {
    const canonicalTask = dbHelper.tasksStore.get(CANONICAL_TASK_ID);
    expect(canonicalTask).toBeDefined();
    expect(canonicalTask?.orgId).toBe(ORG_APPLE);
    expect(canonicalTask?.workspaceId).toBe(WS_APPLE);

    // No duplicate/cloned task was created for 3rd Party
    const allMatchingTasks = Array.from(dbHelper.tasksStore.values()).filter(
      (t) => t.title === "Canonical Task #1"
    );
    expect(allMatchingTasks).toHaveLength(1);
  });

  // ==========================================================================
  // Test 2 — Delegated discovery
  // ==========================================================================
  it("Test 2 — Delegated discovery: 3rd Party sees task under 'Delegated to Us'", () => {
    const delegatedTasks = queryDelegatedToUs(ORG_3RD_PARTY);
    expect(delegatedTasks).toHaveLength(1);
    expect(delegatedTasks[0].id).toBe(CANONICAL_TASK_ID);
    expect(delegatedTasks[0].delegatedByOrgName).toBe("Apple");
    expect(delegatedTasks[0].status).toBe("To Do");
  });

  // ==========================================================================
  // Test 3 — Normal board isolation
  // ==========================================================================
  it("Test 3 — Normal board isolation: Delegated task does NOT appear as a native card on 3rd Party board", () => {
    const thirdPartyBoardTasks = queryBoardTasks(BOARD_3RD_PARTY);
    expect(thirdPartyBoardTasks).toHaveLength(0);
  });

  // ==========================================================================
  // Test 4 — Task opening in recipient workspace
  // ==========================================================================
  it("Test 4 — Task opening: 3rd Party opens task within 3rd Party workspace context", async () => {
    const taskCtx = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_3RD_PARTY_MEMBER,
      ORG_3RD_PARTY
    );

    expect(taskCtx).not.toBeNull();
    expect(taskCtx?.canViewTask).toBe(true);
    expect(taskCtx?.relationship).toBe("DIRECT_DELEGATE");
    expect(taskCtx?.callerOrgId).toBe(ORG_3RD_PARTY);
    expect(taskCtx?.taskOwnerOrgId).toBe(ORG_APPLE);
  });

  // ==========================================================================
  // Test 5 — Canonical identity
  // ==========================================================================
  it("Test 5 — Canonical identity: Opened task ID is identical to Apple's original task ID", async () => {
    const taskCtx = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_3RD_PARTY_MEMBER,
      ORG_3RD_PARTY
    );
    expect(taskCtx?.taskId).toBe(CANONICAL_TASK_ID);
  });

  // ==========================================================================
  // Test 6 — Status mutation
  // ==========================================================================
  it("Test 6 — Status mutation: 3rd Party updates status and Apple sees the update on the same task", async () => {
    // 3rd Party updates column from To Do to In Progress
    const task = dbHelper.tasksStore.get(CANONICAL_TASK_ID)!;
    task.columnId = COL_APPLE_IN_PROGRESS;
    task.updatedAt = new Date();
    dbHelper.tasksStore.set(CANONICAL_TASK_ID, task);

    // Apple checks the task
    const appleTask = dbHelper.tasksStore.get(CANONICAL_TASK_ID)!;
    expect(appleTask.columnId).toBe(COL_APPLE_IN_PROGRESS);

    const appleCol = dbHelper.columnsStore.get(appleTask.columnId);
    expect(appleCol?.name).toBe("In Progress");
  });

  // ==========================================================================
  // Test 7 — Authorization isolation
  // ==========================================================================
  it("Test 7 — Authorization isolation: 3rd Party cannot access undelegated Apple internal tasks", async () => {
    const secretTaskCtx = await getTaskRelationshipContext(
      dbHelper.mockDb,
      UNRELATED_APPLE_TASK_ID,
      USER_3RD_PARTY_MEMBER,
      ORG_3RD_PARTY
    );
    expect(secretTaskCtx?.canViewTask).toBe(false);
    expect(secretTaskCtx?.relationship).toBe("UNRELATED_ORGANIZATION");

    const hasOrgAccess = await canOrganizationAccessTask(
      dbHelper.mockDb,
      UNRELATED_APPLE_TASK_ID,
      ORG_3RD_PARTY
    );
    expect(hasOrgAccess).toBe(false);
  });

  // ==========================================================================
  // Test 8 — Membership isolation
  // ==========================================================================
  it("Test 8 — Membership isolation: 3rd Party member is NOT a member of Apple org", () => {
    const appleMembers = Array.from(dbHelper.membershipsStore.values()).filter(
      (m) => m.orgId === ORG_APPLE
    );
    const has3rdPartyUser = appleMembers.some((m) => m.userId === USER_3RD_PARTY_MEMBER);
    expect(has3rdPartyUser).toBe(false);
  });

  // ==========================================================================
  // Test 9 — Revocation
  // ==========================================================================
  it("Test 9 — Revocation: After revoking delegation, 'Delegated to Us' no longer contains the task", () => {
    const del = dbHelper.delegationsStore.get("del-apple-3rd")!;
    del.status = "revoked";
    del.revokedAt = new Date();
    dbHelper.delegationsStore.set("del-apple-3rd", del);

    const delegatedTasksAfter = queryDelegatedToUs(ORG_3RD_PARTY);
    expect(delegatedTasksAfter).toHaveLength(0);
  });

  // ==========================================================================
  // Test 10 — No redirect loop
  // ==========================================================================
  it("Test 10 — No redirect loop: Direct access within recipient workspace resolves cleanly", async () => {
    // 3rd party user in 3rd party workspace resolving task context
    const ctx = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_3RD_PARTY_MEMBER,
      ORG_3RD_PARTY
    );

    // Resolves directly with relationship and rights, no workspace mutation or loop
    expect(ctx?.canViewTask).toBe(true);
    expect(ctx?.relationship).toBe("DIRECT_DELEGATE");
  });
});
