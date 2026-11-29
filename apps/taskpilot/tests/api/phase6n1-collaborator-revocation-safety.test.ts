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
  getSubtreeDelegationIdsFromNodes,
  type TaskDelegationNode,
} from "@/lib/tasks/delegation-tree";
import {
  getTaskRelationshipContext,
  canOrganizationAccessTask,
} from "@/lib/tasks/task-access";
import type { DbExecutor } from "@/lib/clone/db-executor";
import {
  tasks,
  organizations,
  memberships,
  orgDelegationLinks,
  taskDelegations,
  workspaces,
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
const ORG_CODEXE = "8df59f2c-bf8a-4d95-87d4-a65852495a1a";

const WS_APPLE = "ws-apple-001";
const WS_3RD_PARTY = "ws-3rd-001";

const USER_APPLE_OWNER = "user-apple-owner";
const USER_3RD_PARTY_MEMBER = "user-3rd-party-member";
const USER_CODEXE_MEMBER = "user-codexe-member";

const CANONICAL_TASK_ID = "task-canonical-001";

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  boardId?: string | null;
  title?: string;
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
  requestedByUserId?: string;
  approvedByUserId?: string;
  approvedAt?: Date | null;
  createdAt: Date;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === workspaces) return "workspaces";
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
                if (tableName === "workspaces") {
                  const all = Array.from(workspacesStore.values());
                  if (params.length > 0) {
                    return all.filter((w) => params.includes(w.id));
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
                    if (querySql.includes("task_id") && !params.includes(d.taskId)) {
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
              if (tableName === "task_delegations") {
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
          if (tableName === "task_delegations") {
            for (const id of params) {
              delegationsStore.delete(id);
            }
          }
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
    membershipsStore,
    linksStore,
    delegationsStore,
  };
}

describe("PHASE 6N-1 — Collaborator Revocation & Workspace Projection Safety Suite", () => {
  let dbHelper: ReturnType<typeof createInMemoryTestDb>;

  beforeEach(() => {
    dbHelper = createInMemoryTestDb();

    // 1. Seed Organizations
    dbHelper.orgsStore.set(ORG_APPLE, { id: ORG_APPLE, name: "Apple" });
    dbHelper.orgsStore.set(ORG_3RD_PARTY, { id: ORG_3RD_PARTY, name: "3rd Party" });
    dbHelper.orgsStore.set(ORG_CODEXE, { id: ORG_CODEXE, name: "Codexe" });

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

    // 3. Seed Memberships (Strictly isolated)
    dbHelper.membershipsStore.set("mem-apple-owner", {
      id: "mem-apple-owner",
      userId: USER_APPLE_OWNER,
      orgId: ORG_APPLE,
      role: "owner",
      status: "active",
    });
    dbHelper.membershipsStore.set("mem-3rd-member", {
      id: "mem-3rd-member",
      userId: USER_3RD_PARTY_MEMBER,
      orgId: ORG_3RD_PARTY,
      role: "admin",
      status: "active",
    });
    dbHelper.membershipsStore.set("mem-codexe-member", {
      id: "mem-codexe-member",
      userId: USER_CODEXE_MEMBER,
      orgId: ORG_CODEXE,
      role: "admin",
      status: "active",
    });

    // 4. Seed Canonical Task (Owned by Apple)
    dbHelper.tasksStore.set(CANONICAL_TASK_ID, {
      id: CANONICAL_TASK_ID,
      orgId: ORG_APPLE,
      workspaceId: WS_APPLE,
      title: "Canonical Task #1",
    });
  });

  /**
   * Helper simulating PATCH /api/organizations/[orgId]/delegation-links/[linkId] revocation logic
   */
  async function simulateOrgLinkRevocation(linkId: string, orgId: string) {
    const link = dbHelper.linksStore.get(linkId);
    if (!link) throw new Error("Link not found");

    return await dbHelper.mockDb.transaction(async (tx) => {
      // 1. Mark link as revoked
      link.status = "revoked";
      dbHelper.linksStore.set(linkId, link);

      // 2. Find direct delegations matching link.sourceOrgId -> link.targetOrgId
      const directDelegations = Array.from(dbHelper.delegationsStore.values()).filter(
        (d) =>
          d.delegatedByOrgId === link.sourceOrgId &&
          d.delegatedToOrgId === link.targetOrgId &&
          (d.status === "active" || d.status === "pending")
      );

      const allRevokeIds = new Set<string>();
      for (const d of directDelegations) {
        const allTaskNodes = Array.from(dbHelper.delegationsStore.values()).filter(
          (n) => n.taskId === d.taskId
        );
        const subtreeIds = getSubtreeDelegationIdsFromNodes(
          allTaskNodes,
          d.id,
          ["active", "pending"]
        );
        for (const id of subtreeIds) {
          allRevokeIds.add(id);
        }
      }

      if (allRevokeIds.size > 0) {
        const now = new Date();
        for (const id of allRevokeIds) {
          const node = dbHelper.delegationsStore.get(id);
          if (node) {
            node.status = "revoked";
            node.revokedAt = now;
            node.updatedAt = now;
            dbHelper.delegationsStore.set(id, node);
          }
        }
      }

      return link;
    });
  }

  /**
   * Helper simulating getWorkspaceWithRole() projection logic
   */
  async function simulateGetWorkspaceWithRole(workspaceId: string, userId: string) {
    // 1. Check direct org membership
    const targetWs = dbHelper.workspacesStore.get(workspaceId);
    if (!targetWs) return null;

    const userMemberships = Array.from(dbHelper.membershipsStore.values()).filter(
      (m) => m.userId === userId && m.status === "active"
    );
    const directMembership = userMemberships.find((m) => m.orgId === targetWs.orgId);
    if (directMembership) {
      return {
        workspaceId: targetWs.id,
        role: directMembership.role,
        orgId: targetWs.orgId,
      };
    }

    // 2. Check collaborator projection: requires active task_delegation AND approved org_delegation_link
    const userOrgIds = new Set(userMemberships.map((m) => m.orgId));
    const activeDelegationsToUserOrgs = Array.from(dbHelper.delegationsStore.values()).filter(
      (d) =>
        d.delegatedByOrgId === targetWs.orgId &&
        userOrgIds.has(d.delegatedToOrgId) &&
        d.status === "active"
    );

    for (const del of activeDelegationsToUserOrgs) {
      const orgLink = Array.from(dbHelper.linksStore.values()).find(
        (l) =>
          l.sourceOrgId === del.delegatedByOrgId &&
          l.targetOrgId === del.delegatedToOrgId &&
          l.status === "approved"
      );
      if (orgLink) {
        return {
          workspaceId: targetWs.id,
          role: "collaborator",
          orgId: targetWs.orgId,
        };
      }
    }

    return null;
  }

  // ==========================================================================
  // TEST 1 — Single delegation revocation
  // ==========================================================================
  it("Test 1 — Single delegation: revoking Apple -> 3rd Party revokes link and task delegation, denying workspace and task access", async () => {
    // Setup approved org link
    const linkId = "link-apple-3rd";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    // Setup active task delegation
    const delId = "del-apple-3rd";
    dbHelper.delegationsStore.set(delId, {
      id: delId,
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      delegatedByUserId: USER_APPLE_OWNER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Before revocation: 3rd party has collaborator workspace and task access
    const wsBefore = await simulateGetWorkspaceWithRole(WS_APPLE, USER_3RD_PARTY_MEMBER);
    expect(wsBefore).not.toBeNull();
    expect(wsBefore?.role).toBe("collaborator");

    const taskCtxBefore = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_3RD_PARTY_MEMBER,
      ORG_3RD_PARTY
    );
    expect(taskCtxBefore?.relationship).toBe("DIRECT_DELEGATE");
    expect(taskCtxBefore?.canViewTask).toBe(true);

    // Revoke Apple -> 3rd Party
    await simulateOrgLinkRevocation(linkId, ORG_APPLE);

    // Verify org link status
    expect(dbHelper.linksStore.get(linkId)?.status).toBe("revoked");

    // Verify task delegation status
    const delAfter = dbHelper.delegationsStore.get(delId);
    expect(delAfter?.status).toBe("revoked");
    expect(delAfter?.revokedAt).toBeInstanceOf(Date);

    // Verify 3rd party task access is denied
    const taskCtxAfter = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_3RD_PARTY_MEMBER,
      ORG_3RD_PARTY
    );
    expect(taskCtxAfter?.relationship).toBe("REVOKED_DELEGATE");
    expect(taskCtxAfter?.canViewTask).toBe(false);

    // Verify Apple collaborator workspace is unavailable to 3rd party
    const wsAfter = await simulateGetWorkspaceWithRole(WS_APPLE, USER_3RD_PARTY_MEMBER);
    expect(wsAfter).toBeNull();
  });

  // ==========================================================================
  // TEST 2 — Historical preservation
  // ==========================================================================
  it("Test 2 — Historical preservation: task_delegation row is NOT deleted after revocation", async () => {
    const linkId = "link-apple-3rd";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    const delId = "del-hist-001";
    dbHelper.delegationsStore.set(delId, {
      id: delId,
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      delegatedByUserId: USER_APPLE_OWNER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await simulateOrgLinkRevocation(linkId, ORG_APPLE);

    // Row must still exist
    expect(dbHelper.delegationsStore.has(delId)).toBe(true);
    const row = dbHelper.delegationsStore.get(delId)!;
    expect(row.status).toBe("revoked");
    expect(row.revokedAt).toBeDefined();
    expect(row.taskId).toBe(CANONICAL_TASK_ID);
    expect(row.delegatedByOrgId).toBe(ORG_APPLE);
    expect(row.delegatedToOrgId).toBe(ORG_3RD_PARTY);
  });

  // ==========================================================================
  // TEST 3 — Directional isolation
  // ==========================================================================
  it("Test 3 — Directional isolation: revoking Apple -> 3rd Party does NOT revoke 3rd Party -> Apple", async () => {
    // Forward link: Apple -> 3rd Party
    const linkForward = "link-apple-to-3rd";
    dbHelper.linksStore.set(linkForward, {
      id: linkForward,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    // Reverse link: 3rd Party -> Apple
    const linkReverse = "link-3rd-to-apple";
    dbHelper.linksStore.set(linkReverse, {
      id: linkReverse,
      sourceOrgId: ORG_3RD_PARTY,
      targetOrgId: ORG_APPLE,
      status: "approved",
      createdAt: new Date(),
    });

    // Forward delegation: Apple -> 3rd Party on Canonical Task #1
    const delForward = "del-apple-to-3rd";
    dbHelper.delegationsStore.set(delForward, {
      id: delForward,
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      delegatedByUserId: USER_APPLE_OWNER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Reverse delegation: 3rd Party -> Apple on a 3rd Party Task
    const taskReverseId = "task-3rd-party-task-002";
    dbHelper.tasksStore.set(taskReverseId, {
      id: taskReverseId,
      orgId: ORG_3RD_PARTY,
      workspaceId: WS_3RD_PARTY,
      title: "3rd Party Task",
    });

    const delReverse = "del-3rd-to-apple";
    dbHelper.delegationsStore.set(delReverse, {
      id: delReverse,
      taskId: taskReverseId,
      parentDelegationId: null,
      delegatedByOrgId: ORG_3RD_PARTY,
      delegatedToOrgId: ORG_APPLE,
      delegatedByUserId: USER_3RD_PARTY_MEMBER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Revoke ONLY the forward link: Apple -> 3rd Party
    await simulateOrgLinkRevocation(linkForward, ORG_APPLE);

    // Verify Forward link & delegation are revoked
    expect(dbHelper.linksStore.get(linkForward)?.status).toBe("revoked");
    expect(dbHelper.delegationsStore.get(delForward)?.status).toBe("revoked");

    // Verify Reverse link & delegation remain ACTIVE and untouched
    expect(dbHelper.linksStore.get(linkReverse)?.status).toBe("approved");
    expect(dbHelper.delegationsStore.get(delReverse)?.status).toBe("active");
  });

  // ==========================================================================
  // TEST 4 — Multi-hop subtree cascade
  // ==========================================================================
  it("Test 4 — Multi-hop: Apple -> 3rd Party -> Codexe subtree cascade", async () => {
    // Links: Apple -> 3rd Party, 3rd Party -> Codexe
    const linkAppleTo3rd = "link-apple-3rd";
    dbHelper.linksStore.set(linkAppleTo3rd, {
      id: linkAppleTo3rd,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    const link3rdToCodexe = "link-3rd-codexe";
    dbHelper.linksStore.set(link3rdToCodexe, {
      id: link3rdToCodexe,
      sourceOrgId: ORG_3RD_PARTY,
      targetOrgId: ORG_CODEXE,
      status: "approved",
      createdAt: new Date(),
    });

    // Delegations:
    // Node 1: Apple -> 3rd Party
    const del1 = "del-hop-1";
    dbHelper.delegationsStore.set(del1, {
      id: del1,
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      delegatedByUserId: USER_APPLE_OWNER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Node 2: 3rd Party -> Codexe (downstream child of del1)
    const del2 = "del-hop-2";
    dbHelper.delegationsStore.set(del2, {
      id: del2,
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: del1,
      delegatedByOrgId: ORG_3RD_PARTY,
      delegatedToOrgId: ORG_CODEXE,
      delegatedByUserId: USER_3RD_PARTY_MEMBER,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Revoke root link Apple -> 3rd Party
    await simulateOrgLinkRevocation(linkAppleTo3rd, ORG_APPLE);

    // Both 3rd Party and Codexe delegations must be revoked
    expect(dbHelper.delegationsStore.get(del1)?.status).toBe("revoked");
    expect(dbHelper.delegationsStore.get(del2)?.status).toBe("revoked");

    // Codexe task access is revoked
    const codexeCtx = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_CODEXE_MEMBER,
      ORG_CODEXE
    );
    expect(codexeCtx?.relationship).toBe("REVOKED_DELEGATE");
    expect(codexeCtx?.canViewTask).toBe(false);
  });

  // ==========================================================================
  // TEST 5 — Workspace projection safety
  // ==========================================================================
  it("Test 5 — Workspace projection: getWorkspaceWithRole rejects orphaned delegation when org link is revoked", async () => {
    const linkId = "link-apple-3rd";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "revoked", // Revoked org link
      createdAt: new Date(),
    });

    // Deliberately simulate an orphaned active delegation row (e.g. legacy/corrupted state)
    const delId = "del-orphaned-active";
    dbHelper.delegationsStore.set(delId, {
      id: delId,
      taskId: CANONICAL_TASK_ID,
      parentDelegationId: null,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      delegatedByUserId: USER_APPLE_OWNER,
      status: "active", // still active in DB
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Even if task delegation is active, workspace projection MUST refuse collaborator role because org link is revoked!
    const ws = await simulateGetWorkspaceWithRole(WS_APPLE, USER_3RD_PARTY_MEMBER);
    expect(ws).toBeNull();
  });

  // ==========================================================================
  // TEST 6 — No membership mutation
  // ==========================================================================
  it("Test 6 — No membership mutation: memberships table remains unchanged before and after revocation", async () => {
    const linkId = "link-apple-3rd";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    const membershipsBefore = Array.from(dbHelper.membershipsStore.entries());

    await simulateOrgLinkRevocation(linkId, ORG_APPLE);

    const membershipsAfter = Array.from(dbHelper.membershipsStore.entries());
    expect(membershipsAfter).toEqual(membershipsBefore);
    expect(membershipsAfter).toHaveLength(3);
  });

  // ==========================================================================
  // TEST 7 — No task duplication
  // ==========================================================================
  it("Test 7 — No task duplication: task count remains exactly 1 throughout collaboration lifecycle", async () => {
    const linkId = "link-apple-3rd";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    const tasksCountBefore = dbHelper.tasksStore.size;
    expect(tasksCountBefore).toBe(1);

    await simulateOrgLinkRevocation(linkId, ORG_APPLE);

    const tasksCountAfter = dbHelper.tasksStore.size;
    expect(tasksCountAfter).toBe(1);
    expect(dbHelper.tasksStore.get(CANONICAL_TASK_ID)?.orgId).toBe(ORG_APPLE);
  });

  // ==========================================================================
  // TEST 8 — Normal owner access preserved
  // ==========================================================================
  it("Test 8 — Normal owner access: Apple owner retains full access to its own task after revoking collaborator", async () => {
    const linkId = "link-apple-3rd";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_3RD_PARTY,
      status: "approved",
      createdAt: new Date(),
    });

    await simulateOrgLinkRevocation(linkId, ORG_APPLE);

    const appleOwnerCtx = await getTaskRelationshipContext(
      dbHelper.mockDb,
      CANONICAL_TASK_ID,
      USER_APPLE_OWNER,
      ORG_APPLE
    );
    expect(appleOwnerCtx?.relationship).toBe("OWNER");
    expect(appleOwnerCtx?.canViewTask).toBe(true);
    expect(appleOwnerCtx?.canModifyTask).toBe(true);
    expect(appleOwnerCtx?.taskOwnerOrgId).toBe(ORG_APPLE);
  });
});
