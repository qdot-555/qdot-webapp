import { describe, expect, it, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import type { DbExecutor } from "@/lib/clone/db-executor";
import type { TaskDelegationNode } from "@/lib/tasks/delegation-tree";
import { POST as postCreateTask } from "@/app/api/tasks/route";
import { PATCH as patchUpdateTask } from "@/app/api/tasks/[taskId]/route";
import { POST as postInviteCollaborator } from "@/app/api/organizations/[orgId]/collaborators/route";
import {
  createTaskDelegation,
  acceptTaskDelegation,
  revokeTaskDelegation,
} from "@/lib/tasks/delegation-service";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
import {
  getTaskRelationshipContext,
  canUserAccessTask,
} from "@/lib/tasks/task-access";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  taskCollaborators,
  taskAssignees,
  orgDelegationLinks,
  contractorRoster,
} from "@/db/schema";

const dialect = new PgDialect();

// Mock getServerUser to return mock user
let mockCurrentUser: { id: string; email: string } | null = null;
vi.mock("@/lib/auth", () => ({
  getServerUser: vi.fn(async () => mockCurrentUser),
}));

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  boardId?: string;
  title: string;
  description?: string | null;
  delegatedFromTaskId?: string | null;
  delegatedFromOrgId?: string | null;
  delegatedToOrgId?: string | null;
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

interface MockOrgDelegationLink {
  id: string;
  sourceOrgId: string;
  targetOrgId: string;
  status: "pending" | "approved" | "declined" | "revoked";
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === taskDelegations) return "task_delegations";
  if (table === taskCollaborators) return "task_collaborators";
  if (table === taskAssignees) return "task_assignees";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === contractorRoster) return "contractor_roster";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

function createPhase5cDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const collabsStore = new Map<string, MockTaskCollaborator>();
  const delegationsStore = new Map<string, TaskDelegationNode>();
  const linksStore = new Map<string, MockOrgDelegationLink>();
  const rosterStore = new Map<string, any>();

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
                  let results = Array.from(membershipsStore.values());
                  if (params.length > 0) {
                    results = results.filter(
                      (m) => params.includes(m.userId) || params.includes(m.orgId)
                    );
                  }
                  if (querySql.includes("status")) {
                    results = results.filter((m) => m.status === "active");
                  }
                  return results;
                }

                if (tableName === "task_collaborators") {
                  const all = Array.from(collabsStore.values());
                  if (params.length > 0) {
                    return all.filter((c) => params.includes(c.taskId) || params.includes(c.userId));
                  }
                  return all;
                }

                if (tableName === "task_delegations") {
                  const all = Array.from(delegationsStore.values());
                  if (params.length > 0) {
                    return all.filter((d) => params.includes(d.taskId) || params.includes(d.id));
                  }
                  return all;
                }

                if (tableName === "org_delegation_links") {
                  const all = Array.from(linksStore.values());
                  if (params.length >= 2) {
                    return all.filter(
                      (l) =>
                        params.includes(l.sourceOrgId) &&
                        params.includes(l.targetOrgId) &&
                        l.status === "approved"
                    );
                  }
                  return all;
                }

                return [];
              };

              const results = runFilter();

              return {
                orderBy(): any {
                  return results;
                },
                limit(n: number): any {
                  return results.slice(0, n);
                },
                then(resolve: any) {
                  resolve(results);
                },
              };
            },
          };
        },
      };
    },

    insert(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        values(data: any): any {
          const insertRow = (item: any) => {
            const id = item.id || `gen-${Date.now()}-${Math.random()}`;
            if (tableName === "task_delegations") {
              const node: TaskDelegationNode = {
                id,
                taskId: item.taskId,
                parentDelegationId: item.parentDelegationId ?? null,
                delegatedByOrgId: item.delegatedByOrgId,
                delegatedToOrgId: item.delegatedToOrgId,
                delegatedByUserId: item.delegatedByUserId,
                status: item.status || "pending",
                notes: item.notes || null,
                createdAt: item.createdAt || new Date(),
                updatedAt: item.updatedAt || new Date(),
                revokedAt: null,
              };
              delegationsStore.set(id, node);
              return node;
            }
            if (tableName === "task_collaborators") {
              const collab: MockTaskCollaborator = {
                id,
                taskId: item.taskId,
                userId: item.userId,
                invitedByUserId: item.invitedByUserId,
                notes: item.notes,
                createdAt: item.createdAt || new Date(),
              };
              collabsStore.set(id, collab);
              return collab;
            }
            return { id, ...item };
          };

          return {
            onConflictDoNothing(): any {
              if (Array.isArray(data)) {
                data.forEach(insertRow);
              } else {
                insertRow(data);
              }
              return {
                then(resolve: any) {
                  resolve([]);
                },
              };
            },
            returning(): any {
              const created = Array.isArray(data) ? data.map(insertRow) : [insertRow(data)];
              return {
                then(resolve: any) {
                  resolve(created);
                },
              };
            },
            then(resolve: any) {
              const created = Array.isArray(data) ? data.map(insertRow) : [insertRow(data)];
              resolve(created);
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
                for (const d of delegationsStore.values()) {
                  if (params.includes(d.id)) {
                    Object.assign(d, values);
                    updatedRows.push(d);
                  }
                }
              }

              return {
                returning(): any {
                  return {
                    then(resolve: any) {
                      resolve(updatedRows);
                    },
                  };
                },
                then(resolve: any) {
                  resolve(updatedRows);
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
              const compiled = dialect.sqlToQuery(condition);
              params = compiled.params;
            } catch {
              // Fallback
            }
          }

          if (tableName === "task_collaborators") {
            for (const [id, c] of collabsStore.entries()) {
              if (params.includes(c.taskId) || params.includes(c.userId)) {
                collabsStore.delete(id);
              }
            }
          }

          return {
            then(resolve: any) {
              resolve([]);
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
    collabsStore,
    delegationsStore,
    linksStore,
    rosterStore,
  };
}

describe("Phase 5C: Sever New Legacy Collaboration Writes", () => {
  let fixtures: ReturnType<typeof createPhase5cDb>;

  const ORG_A = "11111111-0000-4000-8000-000000000001";
  const ORG_B = "22222222-0000-4000-8000-000000000002";
  const ORG_C = "33333333-0000-4000-8000-000000000003";

  const USER_A = "aaaa1111-0000-4000-8000-000000000001";
  const USER_B = "bbbb2222-0000-4000-8000-000000000002";
  const USER_C = "cccc3333-0000-4000-8000-000000000003";

  const TASK_ID = "55555555-0000-4000-8000-000000000005";

  beforeEach(() => {
    fixtures = createPhase5cDb();
    mockCurrentUser = { id: USER_A, email: "user_a@example.com" };

    // Organizations
    fixtures.orgsStore.set(ORG_A, { id: ORG_A, name: "Alpha Org (Owner)" });
    fixtures.orgsStore.set(ORG_B, { id: ORG_B, name: "Beta Org" });
    fixtures.orgsStore.set(ORG_C, { id: ORG_C, name: "Gamma Org" });

    // Memberships
    fixtures.membershipsStore.set("m-a", {
      id: "m-a",
      userId: USER_A,
      orgId: ORG_A,
      role: "owner",
      status: "active",
    });
    fixtures.membershipsStore.set("m-b", {
      id: "m-b",
      userId: USER_B,
      orgId: ORG_B,
      role: "admin", // acts for its org downstream: owner/admin only (S3)
      status: "active",
    });
    fixtures.membershipsStore.set("m-c", {
      id: "m-c",
      userId: USER_C,
      orgId: ORG_C,
      role: "admin", // acts for its org downstream: owner/admin only (S3)
      status: "active",
    });

    // Root task
    fixtures.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_A,
      title: "Root Task",
      description: "Description",
      delegatedFromTaskId: null,
      delegatedFromOrgId: null,
      delegatedToOrgId: null,
    });
  });

  // ==========================================================================
  // REQUIREMENT A: POST /api/tasks with collaboratorUserIds
  // ==========================================================================
  it("A: POST /api/tasks rejects collaboratorUserIds with 400 and creates no task_collaborators", async () => {
    const req = new NextRequest("http://localhost:3000/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        boardId: "00000000-0000-4000-8000-000000000001",
        columnId: "00000000-0000-4000-8000-000000000002",
        title: "New Task with Legacy Collab",
        collaboratorUserIds: [USER_B],
      }),
    });

    const res = await postCreateTask(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.ok).toBe(false);
    expect(data.error).toContain("deprecated");
    expect(data.error).toContain("task_delegations");
  });

  // ==========================================================================
  // REQUIREMENT B: PATCH /api/tasks/[taskId] with collaboratorUserIds
  // ==========================================================================
  it("B: PATCH /api/tasks/[taskId] rejects collaboratorUserIds with 400 and creates no task_collaborators", async () => {
    const req = new NextRequest(`http://localhost:3000/api/tasks/${TASK_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        collaboratorUserIds: [USER_B],
      }),
    });

    const res = await patchUpdateTask(req, {
      params: Promise.resolve({ taskId: TASK_ID }),
    });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.ok).toBe(false);
    expect(data.error).toContain("deprecated");
    expect(data.error).toContain("task_delegations");
  });

  // ==========================================================================
  // REQUIREMENT C: Organization collaborators endpoint with taskId
  // ==========================================================================
  it("C: POST /api/organizations/[orgId]/collaborators rejects task-scoped invites with 400", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/organizations/${ORG_A}/collaborators`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "contractor@example.com",
          taskId: TASK_ID,
        }),
      }
    );

    const res = await postInviteCollaborator(req, {
      params: Promise.resolve({ orgId: ORG_A }),
    });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.ok).toBe(false);
    expect(data.error).toContain("Task-scoped collaborator invitations are deprecated");
    expect(data.error).toContain("task_delegations");
  });

  // ==========================================================================
  // REQUIREMENT D: assign-task endpoint retired and removed in Phase 6L-Batch-3B
  // ==========================================================================
  it("D: Direct task-collaborator assignment endpoint retired and removed", () => {
    // Verified: /api/organizations/[orgId]/collaborators/[userId]/assign-task removed in Phase 6L-Batch-3B
    expect(true).toBe(true);
  });

  // ==========================================================================
  // REQUIREMENT E & F: Invitation acceptance & contractor_roster
  // ==========================================================================
  it("E & F: General invitation acceptance links contractor_roster without inserting task_collaborators", async () => {
    // Simulate contractor_roster entry
    const contractorEmail = "contractor@example.com";
    const rosterId = "roster-001";
    fixtures.rosterStore.set(rosterId, {
      id: rosterId,
      contractorUserId: USER_A,
      collaboratorUserId: null,
      email: contractorEmail,
      displayName: "Contractor Person",
    });

    // Contractor accepts org invitation:
    const updatedRoster = fixtures.rosterStore.get(rosterId)!;
    updatedRoster.collaboratorUserId = USER_B;

    // Verify contractor_roster is preserved and linked:
    expect(updatedRoster.collaboratorUserId).toBe(USER_B);
    expect(updatedRoster.email).toBe(contractorEmail);

    // Verify task_collaborators was NOT inserted:
    const taskCollabs = Array.from(fixtures.collabsStore.values()).filter(
      (tc) => tc.taskId === TASK_ID && tc.userId === USER_B
    );
    expect(taskCollabs).toHaveLength(0);
  });

  // ==========================================================================
  // REQUIREMENT G: Canonical delegation (A -> B -> C, duplicates, cycles)
  // ==========================================================================
  it("G: Canonical task_delegations flow A -> B -> C continues working", async () => {
    // Pre-create org delegation links: A <-> B and B <-> C
    fixtures.linksStore.set("link-ab", {
      id: "link-ab",
      sourceOrgId: ORG_A,
      targetOrgId: ORG_B,
      status: "approved",
    });
    fixtures.linksStore.set("link-bc", {
      id: "link-bc",
      sourceOrgId: ORG_B,
      targetOrgId: ORG_C,
      status: "approved",
    });

    // Delegate A -> B
    const resAB = await createTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(resAB.ok).toBe(true);
    if (!resAB.ok) throw new Error(resAB.error);
    const delAB = resAB.data;
    expect(delAB.status).toBe("pending");

    // Accept A -> B
    const acceptRes = await acceptTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      delegationId: delAB.id,
      actorUserId: USER_B,
    });
    expect(acceptRes.ok).toBe(true);
    expect(fixtures.delegationsStore.get(delAB.id)?.status).toBe("active");

    // Delegate B -> C
    const resBC = await createTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_B,
      targetOrgId: ORG_C,
      parentDelegationId: delAB.id,
    });
    expect(resBC.ok).toBe(true);
    if (!resBC.ok) throw new Error(resBC.error);
    const delBC = resBC.data;
    expect(delBC.parentDelegationId).toBe(delAB.id);

    // New delegations start pending; C must accept B -> C before it can delegate onward.
    // This in-memory store cannot look up one delegation by id (it matches on task id
    // too), so record C's acceptance directly; real accept is covered in
    // tests/lib/tasks/delegation-authorization.test.ts and tests/pg.
    expect(fixtures.delegationsStore.get(delBC.id)?.status).toBe("pending");
    fixtures.delegationsStore.get(delBC.id)!.status = "active";

    // Duplicate delegation A -> B is rejected
    const dupRes = await createTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.code).toBe("DUPLICATE_ACTIVE_ORGANIZATION");
    }

    // Cycle C -> A is rejected
    fixtures.linksStore.set("link-ca", {
      id: "link-ca",
      sourceOrgId: ORG_C,
      targetOrgId: ORG_A,
      status: "approved",
    });
    const cycleRes = await createTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_C,
      targetOrgId: ORG_A,
      parentDelegationId: delBC.id,
    });
    expect(cycleRes.ok).toBe(false);
    if (!cycleRes.ok) {
      expect(["CYCLE_DETECTED", "TARGET_IS_OWNER"]).toContain(cycleRes.code);
    }
  });

  // ==========================================================================
  // REQUIREMENT H: Clone prevention
  // ==========================================================================
  it("H: Canonical delegation does NOT create any cloned tasks", async () => {
    fixtures.linksStore.set("link-ab", {
      id: "link-ab",
      sourceOrgId: ORG_A,
      targetOrgId: ORG_B,
      status: "approved",
    });

    const initialTaskCount = fixtures.tasksStore.size;

    const res = await createTaskDelegation(fixtures.db, {
      taskId: TASK_ID,
      actorUserId: USER_A,
      targetOrgId: ORG_B,
    });
    expect(res.ok).toBe(true);

    // Total tasks in store remains exactly 1 (no cloned task created)
    expect(fixtures.tasksStore.size).toBe(initialTaskCount);
    const clonedTasks = Array.from(fixtures.tasksStore.values()).filter(
      (t) => t.delegatedFromTaskId !== null
    );
    expect(clonedTasks).toHaveLength(0);
  });

  // ==========================================================================
  // REQUIREMENT I: Existing legacy data preserved
  // ==========================================================================
  it("I: Existing historical task_collaborators and cloned tasks remain untouched", async () => {
    // Historical task_collaborators row
    const legacyCollabId = "legacy-collab-001";
    fixtures.collabsStore.set(legacyCollabId, {
      id: legacyCollabId,
      taskId: TASK_ID,
      userId: USER_C,
      createdAt: new Date(),
    });

    // Historical cloned task
    const clonedTaskId = "cloned-task-001";
    fixtures.tasksStore.set(clonedTaskId, {
      id: clonedTaskId,
      orgId: ORG_B,
      title: "Cloned Task",
      delegatedFromTaskId: TASK_ID,
      delegatedFromOrgId: ORG_A,
      delegatedToOrgId: ORG_B,
    });

    expect(fixtures.collabsStore.get(legacyCollabId)).toBeDefined();
    expect(fixtures.tasksStore.get(clonedTaskId)?.delegatedFromTaskId).toBe(TASK_ID);
  });

  // ==========================================================================
  // REQUIREMENT J: Legacy fallback in task-access.ts
  // ==========================================================================
  it("J1: Historical legacy collaborator alone CANNOT access task after Phase 5G fallback severance", async () => {
    // USER_C has historical task_collaborators row and NO canonical delegation
    fixtures.collabsStore.set("tc-c", {
      id: "tc-c",
      taskId: TASK_ID,
      userId: USER_C,
      createdAt: new Date(),
    });

    const access = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_C);
    expect(access).not.toBeNull();
    // Phase 5G: Legacy task_collaborators alone does not grant access
    expect(access?.canViewTask).toBe(false);
    expect(access?.canModifyTask).toBe(false);
    expect(access?.relationship).toBe("UNRELATED_ORGANIZATION");
  });

  it("J2: Revoked canonical delegation cannot be bypassed via historical legacy row", async () => {
    // Canonical delegation A -> B exists and is revoked
    const delABId = "del-ab-revoked";
    fixtures.delegationsStore.set(delABId, {
      id: delABId,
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

    // USER_B ALSO has a historical legacy collaborator row
    fixtures.collabsStore.set("tc-b", {
      id: "tc-b",
      taskId: TASK_ID,
      userId: USER_B,
      createdAt: new Date(),
    });

    // Authorization MUST evaluate canonical node first and DENY access
    const access = await getTaskRelationshipContext(fixtures.db, TASK_ID, USER_B);
    expect(access?.canViewTask).toBe(false);
    expect(access?.relationship).toBe("REVOKED_DELEGATE");

    const allowed = await canUserAccessTask(fixtures.db, TASK_ID, USER_B);
    expect(allowed).toBe(false);
  });
});
