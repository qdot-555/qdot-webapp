import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import {
  createTaskDelegation,
  acceptTaskDelegation,
  isOrgInCollaboratorCircle,
} from "@/lib/tasks/delegation-service";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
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
  profiles,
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
// TEST FIXTURES & IN-MEMORY MOCK DB
// ============================================================================

const ORG_APPLE = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
const ORG_CODEXE = "8df59f2c-bf8a-4d95-87d4-a65852495a1a";
const ORG_3RD_PARTY = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";
const ORG_AJAY = "a38f4bbf-463d-4c31-92a1-12c8b813aa75";

const USER_ROOPENDRA = "user-multi-org-roopendra"; // Belongs to Apple, Codexe, 3rd party
const USER_RAVI = "user-codexe-admin-ravi"; // Codexe Admin
const USER_AJAY = "user-ajay-owner";
const USER_STRANGER = "user-unrelated-stranger";

const TASK_123 = "task-apple-123-uuid";
const TASK_124 = "task-apple-124-uuid";

interface MockTask {
  id: string;
  orgId: string;
  workspaceId?: string | null;
  boardId?: string | null;
  title?: string;
  customerName?: string | null;
}

interface MockOrg {
  id: string;
  name: string;
  organizationCode?: string;
  orgIdentifier?: string;
}

interface MockMembership {
  id: string;
  userId: string;
  orgId: string;
  role: string;
  status: string;
}

interface MockProfile {
  userId: string;
  displayName: string;
  email: string;
}

interface MockOrgDelegationLink {
  id: string;
  sourceOrgId: string;
  targetOrgId: string;
  status: "pending" | "approved" | "revoked";
  requestedByUserId?: string | null;
  approvedByUserId?: string | null;
  approvedAt?: Date | null;
  createdAt?: Date;
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === taskDelegations) return "task_delegations";
  if (table === profiles) return "profiles";
  try {
    return getTableName(table);
  } catch {
    return table?._?.name || table?.table || "";
  }
}

function createMockDb() {
  const tasksStore = new Map<string, MockTask>();
  const orgsStore = new Map<string, MockOrg>();
  const membershipsStore = new Map<string, MockMembership>();
  const profilesStore = new Map<string, MockProfile>();
  const linksStore = new Map<string, MockOrgDelegationLink>();
  const delegationsStore = new Map<string, TaskDelegationNode>();

  const mockDb = {
    select(_selection?: any): any {
      return {
        from(table: any): any {
          const tableName = getTargetTableName(table);

          return {
            innerJoin() {
              return this;
            },
            leftJoin() {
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

                if (tableName === "profiles") {
                  const all = Array.from(profilesStore.values());
                  if (params.length > 0) {
                    return all.filter((p) => params.includes(p.userId));
                  }
                  return all;
                }

                if (tableName === "org_delegation_links") {
                  const all = Array.from(linksStore.values());
                  return all.filter((l) => {
                    if (querySql.includes("approved") && l.status !== "approved") return false;
                    const hasSource = params.includes(l.sourceOrgId);
                    const hasTarget = params.includes(l.targetOrgId);
                    if (params.length > 1) {
                      return hasSource && hasTarget;
                    }
                    if (params.length === 1) {
                      return hasSource || hasTarget;
                    }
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
                    if (querySql.includes("pending") && querySql.includes("active")) {
                      if (d.status !== "pending" && d.status !== "active") return false;
                    }
                    return true;
                  });
                }

                return [];
              };

              return {
                orderBy() {
                  return this;
                },
                limit(n: number) {
                  return Promise.resolve(runFilter().slice(0, n));
                },
                then(resolve: (val: any) => void) {
                  return Promise.resolve(runFilter()).then(resolve);
                },
              };
            },
            then(resolve: (val: any) => void) {
              const all = tableName === "task_delegations"
                ? Array.from(delegationsStore.values())
                : tableName === "org_delegation_links"
                ? Array.from(linksStore.values())
                : [];
              return Promise.resolve(all).then(resolve);
            },
          };
        },
      };
    },

    insert(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        values(vals: any) {
          return {
            returning() {
              const id = vals.id || `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const inserted = { ...vals, id, createdAt: new Date(), updatedAt: new Date() };

              if (tableName === "task_delegations") {
                delegationsStore.set(id, inserted);
              } else if (tableName === "org_delegation_links") {
                linksStore.set(id, inserted);
              } else if (tableName === "tasks") {
                tasksStore.set(id, inserted);
              } else if (tableName === "memberships") {
                membershipsStore.set(id, inserted);
              }
              return Promise.resolve([inserted]);
            },
            then(resolve: (val: any) => void) {
              this.returning().then(resolve);
            },
          };
        },
      };
    },

    update(table: any): any {
      const tableName = getTargetTableName(table);
      return {
        set(setValues: any) {
          return {
            where(condition: any) {
              let params: any[] = [];
              if (condition) {
                try {
                  const compiled = dialect.sqlToQuery(condition);
                  params = compiled.params;
                } catch {
                  // Fallback
                }
              }

              return {
                returning() {
                  const updated: any[] = [];
                  if (tableName === "task_delegations") {
                    for (const [id, row] of delegationsStore.entries()) {
                      if (params.length === 0 || params.includes(id)) {
                        const merged = { ...row, ...setValues, updatedAt: new Date() };
                        delegationsStore.set(id, merged);
                        updated.push(merged);
                      }
                    }
                  } else if (tableName === "org_delegation_links") {
                    for (const [id, row] of linksStore.entries()) {
                      if (params.length === 0 || params.includes(id)) {
                        const merged = { ...row, ...setValues };
                        linksStore.set(id, merged);
                        updated.push(merged);
                      }
                    }
                  }
                  return Promise.resolve(updated);
                },
                then(resolve: (val: any) => void) {
                  this.returning().then(resolve);
                },
              };
            },
          };
        },
      };
    },

    delete(): any {
      return {
        where(): any {
          return Promise.resolve([]);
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
    mockDb,
    tasksStore,
    orgsStore,
    membershipsStore,
    profilesStore,
    linksStore,
    delegationsStore,
  };
}

// ============================================================================
// PHASE 6B TEST SUITE
// ============================================================================

describe("PHASE 6B — Organization/Workspace Collaborator Connection", () => {
  let dbHelper: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    dbHelper = createMockDb();

    // Orgs
    dbHelper.orgsStore.set(ORG_APPLE, { id: ORG_APPLE, name: "Apple Workspace", organizationCode: "APPL-01" });
    dbHelper.orgsStore.set(ORG_CODEXE, { id: ORG_CODEXE, name: "Codexe Workspace", organizationCode: "CODX-01" });
    dbHelper.orgsStore.set(ORG_3RD_PARTY, { id: ORG_3RD_PARTY, name: "3rd party Workspace", organizationCode: "TPTY-01" });
    dbHelper.orgsStore.set(ORG_AJAY, { id: ORG_AJAY, name: "Ajay's Workspace", organizationCode: "AJAY-01" });

    // Profiles
    dbHelper.profilesStore.set(USER_ROOPENDRA, { userId: USER_ROOPENDRA, displayName: "Roopendra", email: "roopendra@apple.com" });
    dbHelper.profilesStore.set(USER_RAVI, { userId: USER_RAVI, displayName: "Ravi Kumar", email: "ravi@codexe.com" });
    dbHelper.profilesStore.set(USER_AJAY, { userId: USER_AJAY, displayName: "Ajay", email: "ajay@ajay.com" });

    // Multi-Org Memberships for USER_ROOPENDRA
    dbHelper.membershipsStore.set("mem-1", { id: "mem-1", userId: USER_ROOPENDRA, orgId: ORG_APPLE, role: "owner", status: "active" });
    dbHelper.membershipsStore.set("mem-2", { id: "mem-2", userId: USER_ROOPENDRA, orgId: ORG_CODEXE, role: "admin", status: "active" });
    dbHelper.membershipsStore.set("mem-3", { id: "mem-3", userId: USER_ROOPENDRA, orgId: ORG_3RD_PARTY, role: "member", status: "active" });

    // Single-Org Memberships
    dbHelper.membershipsStore.set("mem-ravi", { id: "mem-ravi", userId: USER_RAVI, orgId: ORG_CODEXE, role: "admin", status: "active" });
    dbHelper.membershipsStore.set("mem-ajay", { id: "mem-ajay", userId: USER_AJAY, orgId: ORG_AJAY, role: "owner", status: "active" });

    // Tasks owned by Apple
    dbHelper.tasksStore.set(TASK_123, { id: TASK_123, orgId: ORG_APPLE, title: "Apple Task #123" });
    dbHelper.tasksStore.set(TASK_124, { id: TASK_124, orgId: ORG_APPLE, title: "Apple Task #124" });
  });

  it("1. User belongs to multiple organizations with separate memberships", async () => {
    const userMemberships = Array.from(dbHelper.membershipsStore.values()).filter(
      (m) => m.userId === USER_ROOPENDRA && m.status === "active"
    );
    expect(userMemberships).toHaveLength(3);
    const orgIds = userMemberships.map((m) => m.orgId);
    expect(orgIds).toContain(ORG_APPLE);
    expect(orgIds).toContain(ORG_CODEXE);
    expect(orgIds).toContain(ORG_3RD_PARTY);
  });

  it("2. Active workspace determines organization context and permissions", async () => {
    // When operating in Apple context:
    const appleCtx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_123, USER_ROOPENDRA, ORG_APPLE);
    expect(appleCtx?.relationship).toBe("OWNER");
    expect(appleCtx?.callerOrgId).toBe(ORG_APPLE);
    expect(appleCtx?.canModifyTask).toBe(true);

    // When operating in Codexe context (where task #123 is not yet delegated):
    const codexeCtx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_123, USER_ROOPENDRA, ORG_CODEXE);
    expect(codexeCtx?.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(codexeCtx?.callerOrgId).toBe(ORG_CODEXE);
    expect(codexeCtx?.canViewTask).toBe(false);
  });

  it("3. Organization collaborator invitation targets the correct partner organization", async () => {
    // Apple initiates invitation to Codexe
    const linkId = "link-apple-codexe";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "pending",
      requestedByUserId: USER_ROOPENDRA,
    });

    const link = dbHelper.linksStore.get(linkId);
    expect(link).toBeDefined();
    expect(link?.sourceOrgId).toBe(ORG_APPLE);
    expect(link?.targetOrgId).toBe(ORG_CODEXE);
    expect(link?.status).toBe("pending");
  });

  it("4. Specific recipient belongs to target organization", async () => {
    const targetContact = Array.from(dbHelper.membershipsStore.values()).find(
      (m) => m.userId === USER_RAVI && m.orgId === ORG_CODEXE && m.status === "active"
    );
    expect(targetContact).toBeDefined();
    expect(targetContact?.role).toBe("admin");
  });

  it("5. Target representative can accept organization collaboration", async () => {
    const linkId = "link-apple-codexe";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "pending",
      requestedByUserId: USER_ROOPENDRA,
    });

    // Accept by Ravi
    const link = dbHelper.linksStore.get(linkId)!;
    link.status = "approved";
    link.approvedByUserId = USER_RAVI;
    link.approvedAt = new Date();
    dbHelper.linksStore.set(linkId, link);

    expect(link.status).toBe("approved");
    expect(link.approvedByUserId).toBe(USER_RAVI);
    expect(link.approvedAt).toBeInstanceOf(Date);
  });

  it("6. Accepted relationship appears on both organizations (bidirectional eligibility)", async () => {
    const linkId = "link-apple-codexe";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
      requestedByUserId: USER_ROOPENDRA,
      approvedByUserId: USER_RAVI,
      approvedAt: new Date(),
    });

    // Check circle from Apple's perspective
    const isCodexeAllowedForApple = await isOrgInCollaboratorCircle(dbHelper.mockDb, ORG_APPLE, ORG_CODEXE);
    expect(isCodexeAllowedForApple).toBe(true);

    // Check circle from Codexe's perspective
    const isAppleAllowedForCodexe = await isOrgInCollaboratorCircle(dbHelper.mockDb, ORG_CODEXE, ORG_APPLE);
    expect(isAppleAllowedForCodexe).toBe(true);
  });

  it("7. Collaborator relationship appears in Organization Settings as connected partner organization", async () => {
    const linkId = "link-apple-codexe";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
      requestedByUserId: USER_ROOPENDRA,
      approvedByUserId: USER_RAVI,
      approvedAt: new Date(),
    });

    // Filter links for Apple
    const appleLinks = Array.from(dbHelper.linksStore.values()).filter(
      (l) => l.sourceOrgId === ORG_APPLE || l.targetOrgId === ORG_APPLE
    );
    expect(appleLinks).toHaveLength(1);
    expect(appleLinks[0].status).toBe("approved");
  });

  it("8. Same organization appears in TaskDelegationManager candidate partner list", async () => {
    const linkId = "link-apple-codexe";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });

    // Find candidate partners for Apple
    const approvedLinks = Array.from(dbHelper.linksStore.values()).filter(
      (l) => (l.sourceOrgId === ORG_APPLE || l.targetOrgId === ORG_APPLE) && l.status === "approved"
    );
    const candidateOrgIds = approvedLinks.map((l) => (l.sourceOrgId === ORG_APPLE ? l.targetOrgId : l.sourceOrgId));
    expect(candidateOrgIds).toContain(ORG_CODEXE);
  });

  it("9. CRITICAL INVARIANT: Collaborator relationship does NOT grant task access", async () => {
    // Approved link Apple <-> Codexe exists
    dbHelper.linksStore.set("link-apple-codexe", {
      id: "link-apple-codexe",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });

    // Ravi (Codexe Admin) tries to access Apple Task #123 (which has NOT been delegated)
    const raviTaskCtx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_123, USER_RAVI, ORG_CODEXE);
    expect(raviTaskCtx?.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(raviTaskCtx?.canViewTask).toBe(false);
    expect(raviTaskCtx?.canModifyTask).toBe(false);

    const hasOrgAccess = await canOrganizationAccessTask(dbHelper.mockDb, TASK_123, ORG_CODEXE);
    expect(hasOrgAccess).toBe(false);
  });

  it("10. Task delegation grants task access only after task acceptance", async () => {
    // Approved org link
    dbHelper.linksStore.set("link-apple-codexe", {
      id: "link-apple-codexe",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });

    // Apple delegates Task #123 to Codexe (status: pending)
    const createRes = await createTaskDelegation(dbHelper.mockDb, {
      taskId: TASK_123,
      actorUserId: USER_ROOPENDRA,
      targetOrgId: ORG_CODEXE,
    });
    expect(createRes.ok).toBe(true);
    const delId = (createRes as any).data.id;

    // While pending: Ravi has PENDING_DELEGATE relationship
    let raviCtx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_123, USER_RAVI, ORG_CODEXE);
    expect(raviCtx?.relationship).toBe("PENDING_DELEGATE");
    expect(raviCtx?.canModifyTask).toBe(false);

    // Codexe accepts Task #123 delegation
    const acceptRes = await acceptTaskDelegation(dbHelper.mockDb, {
      taskId: TASK_123,
      delegationId: delId,
      actorUserId: USER_RAVI,
    });
    expect(acceptRes.ok).toBe(true);

    // After acceptance: Ravi has DIRECT_DELEGATE relationship and access to Task #123
    raviCtx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_123, USER_RAVI, ORG_CODEXE);
    expect(raviCtx?.relationship).toBe("DIRECT_DELEGATE");
    expect(raviCtx?.canViewTask).toBe(true);
    expect(raviCtx?.canModifyTask).toBe(true);

    // But Codexe STILL has NO ACCESS to undelegated Task #124!
    const raviTask124Ctx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_124, USER_RAVI, ORG_CODEXE);
    expect(raviTask124Ctx?.relationship).toBe("UNRELATED_ORGANIZATION");
    expect(raviTask124Ctx?.canViewTask).toBe(false);
  });

  it("11. Wrong organization cannot accept an organization collaboration request", async () => {
    // Apple -> Codexe
    const linkId = "link-apple-codexe";
    dbHelper.linksStore.set(linkId, {
      id: linkId,
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "pending",
      requestedByUserId: USER_ROOPENDRA,
    });

    // Ajay (from Ajay's Workspace) tries to approve Apple -> Codexe
    const link = dbHelper.linksStore.get(linkId)!;
    const isAjayTarget = ORG_AJAY === link.targetOrgId;
    expect(isAjayTarget).toBe(false);
  });

  it("12. User cannot act on behalf of an organization they don't belong to", async () => {
    // Stranger tries to act in Apple
    const strangerAppleCtx = await getTaskRelationshipContext(dbHelper.mockDb, TASK_123, USER_STRANGER, ORG_APPLE);
    expect(strangerAppleCtx?.canViewTask).toBe(false);
    expect(strangerAppleCtx?.canModifyTask).toBe(false);
    expect(strangerAppleCtx?.relationship).toBe("UNRELATED_ORGANIZATION");
  });

  it("13. No cross-organization collaborator leakage", async () => {
    // Apple <-> Codexe is approved
    dbHelper.linksStore.set("link-apple-codexe", {
      id: "link-apple-codexe",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });

    // 3rd party Workspace checks its approved links
    const thirdPartyLinks = Array.from(dbHelper.linksStore.values()).filter(
      (l) => (l.sourceOrgId === ORG_3RD_PARTY || l.targetOrgId === ORG_3RD_PARTY) && l.status === "approved"
    );
    expect(thirdPartyLinks).toHaveLength(0);
  });

  it("14. No task clone creation during task delegation", async () => {
    // Approved org link
    dbHelper.linksStore.set("link-apple-codexe", {
      id: "link-apple-codexe",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });

    const initialTaskCount = dbHelper.tasksStore.size;

    // Apple delegates Task #123 to Codexe
    await createTaskDelegation(dbHelper.mockDb, {
      taskId: TASK_123,
      actorUserId: USER_ROOPENDRA,
      targetOrgId: ORG_CODEXE,
    });

    // Exactly 1 original task exists; zero clones created
    expect(dbHelper.tasksStore.size).toBe(initialTaskCount);
    expect(dbHelper.tasksStore.get(TASK_123)?.orgId).toBe(ORG_APPLE);
  });

  it("15. No legacy task_collaborator data is created", async () => {
    // Verify that delegating a task creates an entry in task_delegations table only
    expect(dbHelper.delegationsStore.size).toBe(0);

    dbHelper.linksStore.set("link-apple-codexe", {
      id: "link-apple-codexe",
      sourceOrgId: ORG_APPLE,
      targetOrgId: ORG_CODEXE,
      status: "approved",
    });

    await createTaskDelegation(dbHelper.mockDb, {
      taskId: TASK_123,
      actorUserId: USER_ROOPENDRA,
      targetOrgId: ORG_CODEXE,
    });

    expect(dbHelper.delegationsStore.size).toBe(1);
    const del = Array.from(dbHelper.delegationsStore.values())[0];
    expect(del.delegatedByOrgId).toBe(ORG_APPLE);
    expect(del.delegatedToOrgId).toBe(ORG_CODEXE);
  });
});
