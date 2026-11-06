import { describe, expect, it, beforeEach, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import {
  createTaskDelegation,
  acceptTaskDelegation,
  declineTaskDelegation,
  revokeTaskDelegation,
  listPrivacyScopedDelegations,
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
const ORG_UNRELATED = "99999999-9999-9999-9999-999999999999";

const USER_APPLE = "user-apple-owner";
const USER_CODEXE = "user-codexe-admin";
const USER_3RD_PARTY = "user-3rd-party-member";
const USER_AJAY = "user-ajay-owner";
const USER_UNRELATED = "user-unrelated-member";

const TASK_ID = "719b0ede-0c5c-457c-9212-a3cd591f6e21";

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
}

function getTargetTableName(table: any): string {
  if (table === tasks) return "tasks";
  if (table === organizations) return "organizations";
  if (table === memberships) return "memberships";
  if (table === orgDelegationLinks) return "org_delegation_links";
  if (table === taskDelegations) return "task_delegations";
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
  const linksStore = new Map<string, MockOrgDelegationLink>();
  const delegationsStore = new Map<string, TaskDelegationNode>();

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
                    if (querySql.includes("task_delegations\".\"task_id\" =") && !params.includes(d.taskId)) {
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

    insert(table: any): any {
      const tableName = getTargetTableName(table);

      return {
        values(row: any): any {
          return {
            returning() {
              if (tableName === "task_delegations") {
                const id = row.id || `del-${Math.random().toString(36).substring(2, 9)}`;
                const created: TaskDelegationNode = {
                  id,
                  taskId: row.taskId,
                  parentDelegationId: row.parentDelegationId ?? null,
                  delegatedByOrgId: row.delegatedByOrgId,
                  delegatedToOrgId: row.delegatedToOrgId,
                  delegatedByUserId: row.delegatedByUserId || null,
                  status: row.status || "pending",
                  notes: row.notes ?? null,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                  revokedAt: null,
                };
                delegationsStore.set(id, created);
                return Promise.resolve([created]);
              }
              return Promise.resolve([row]);
            },
            then(resolve: (val: any) => void) {
              return this.returning().then(resolve);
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
                for (const [id, del] of delegationsStore.entries()) {
                  if (params.length === 0 || params.includes(id)) {
                    const updated = {
                      ...del,
                      ...values,
                      updatedAt: new Date(),
                    };
                    delegationsStore.set(id, updated);
                    updatedRows.push(updated);
                  }
                }
              }

              return {
                returning() {
                  return Promise.resolve(updatedRows);
                },
                then(resolve: (val: any) => void) {
                  return Promise.resolve(updatedRows).then(resolve);
                },
              };
            },
          };
        },
      };
    },

    delete(table: any): any {
      return {
        where(_condition: any): any {
          return {
            then(resolve: (val: any) => void) {
              return Promise.resolve([]).then(resolve);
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
    // No task_assignees here: revocation's assignment cleanup finds nothing to end
    // (covered against real Postgres in tests/pg/assignee-revocation.pgtest.ts).
    delete: () => ({ where: () => ({ returning: async () => [] }) }),
  });

  return {
    mockDb,
    tasksStore,
    orgsStore,
    membershipsStore,
    linksStore,
    delegationsStore,
  };
}

describe("PHASE 6A: Incoming Delegation / Recipient Flow Tests", () => {
  let dbEnv: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    dbEnv = createMockDb();

    // Setup Orgs
    dbEnv.orgsStore.set(ORG_APPLE, { id: ORG_APPLE, name: "Apple" });
    dbEnv.orgsStore.set(ORG_CODEXE, { id: ORG_CODEXE, name: "Codexe" });
    dbEnv.orgsStore.set(ORG_3RD_PARTY, { id: ORG_3RD_PARTY, name: "3rd party" });
    dbEnv.orgsStore.set(ORG_AJAY, { id: ORG_AJAY, name: "Ajay's" });
    dbEnv.orgsStore.set(ORG_UNRELATED, { id: ORG_UNRELATED, name: "Unrelated Org" });

    // Setup Memberships
    dbEnv.membershipsStore.set("mem-1", { id: "mem-1", userId: USER_APPLE, orgId: ORG_APPLE, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("mem-2", { id: "mem-2", userId: USER_CODEXE, orgId: ORG_CODEXE, role: "admin", status: "active" });
    dbEnv.membershipsStore.set("mem-3", { id: "mem-3", userId: USER_3RD_PARTY, orgId: ORG_3RD_PARTY, role: "admin", status: "active" }); // acts for its org downstream: owner/admin only (S3)
    dbEnv.membershipsStore.set("mem-4", { id: "mem-4", userId: USER_AJAY, orgId: ORG_AJAY, role: "owner", status: "active" });
    dbEnv.membershipsStore.set("mem-5", { id: "mem-5", userId: USER_UNRELATED, orgId: ORG_UNRELATED, role: "member", status: "active" });

    // Setup Collaborator Circle Links (Approved)
    dbEnv.linksStore.set("link-1", { id: "link-1", sourceOrgId: ORG_APPLE, targetOrgId: ORG_CODEXE, status: "approved" });
    dbEnv.linksStore.set("link-2", { id: "link-2", sourceOrgId: ORG_CODEXE, targetOrgId: ORG_3RD_PARTY, status: "approved" });
    dbEnv.linksStore.set("link-3", { id: "link-3", sourceOrgId: ORG_3RD_PARTY, targetOrgId: ORG_AJAY, status: "approved" });

    // Setup Root Task
    dbEnv.tasksStore.set(TASK_ID, {
      id: TASK_ID,
      orgId: ORG_APPLE,
      workspaceId: "ws-apple",
      boardId: "board-apple",
      title: "test the flow",
      customerName: "Acme Corp (Confidential)",
    });
  });

  // 1. Apple creates pending Apple -> Codexe delegation
  it("1. Apple creates pending Apple -> Codexe delegation", async () => {
    const res = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
      parentDelegationId: null,
      notes: "Please inspect this task",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.status).toBe("pending");
    expect(res.data.delegatedByOrgId).toBe(ORG_APPLE);
    expect(res.data.delegatedToOrgId).toBe(ORG_CODEXE);
    expect(res.data.notes).toBe("Please inspect this task");
  });

  // 2. Codexe can retrieve the incoming pending delegation
  // A pending recipient is not yet a collaboration neighbour: it finds the request in its
  // incoming queue (/api/organizations/:orgId/delegations/incoming), not in the task's list.
  it("2. The delegating org lists the pending request; the pending recipient gets no task neighbour list", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    expect(createRes.ok).toBe(true);

    const appleList = await listPrivacyScopedDelegations(dbEnv.mockDb, { taskId: TASK_ID, actorUserId: USER_APPLE });
    expect(appleList.ok).toBe(true);
    if (!appleList.ok) return;
    expect(appleList.data.length).toBe(1);
    expect(appleList.data[0].delegatedToOrgId).toBe(ORG_CODEXE);
    expect(appleList.data[0].status).toBe("pending");

    const codexeList = await listPrivacyScopedDelegations(dbEnv.mockDb, { taskId: TASK_ID, actorUserId: USER_CODEXE });
    expect(codexeList.ok).toBe(false);
  });

  // 3. Apple cannot accept its own outgoing delegation
  it("3. Apple cannot accept its own outgoing delegation", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");

    const acceptRes = await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_APPLE, // Apple user trying to accept
    });

    expect(acceptRes.ok).toBe(false);
    if (!acceptRes.ok) {
      expect(acceptRes.code).toBe("NOT_AUTHORIZED");
    }
  });

  // 4. Codexe can accept the incoming delegation
  it("4. Codexe can accept the incoming delegation", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");

    const acceptRes = await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_CODEXE,
    });

    expect(acceptRes.ok).toBe(true);
    if (acceptRes.ok) {
      expect(acceptRes.data.status).toBe("active");
    }
  });

  // 5. Codexe can decline the incoming delegation
  it("5. Codexe can decline the incoming delegation", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");

    const declineRes = await declineTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_CODEXE,
    });

    expect(declineRes.ok).toBe(true);
    if (declineRes.ok) {
      expect(declineRes.data.status).toBe("declined");
    }
  });

  // 6. Accept changes pending -> active
  it("6. Accept changes pending -> active according to existing lifecycle", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");
    expect(createRes.data.status).toBe("pending");

    await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_CODEXE,
    });

    const node = dbEnv.delegationsStore.get(createRes.data.id);
    expect(node?.status).toBe("active");
  });

  // 7. Decline does not grant task access
  it("7. Decline does not grant task access", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");

    await declineTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_CODEXE,
    });

    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, TASK_ID, USER_CODEXE);
    expect(ctx?.relationship).toBe("DECLINED_DELEGATE");
    expect(ctx?.canViewTask).toBe(false);
    expect(ctx?.canModifyTask).toBe(false);

    const canOrgAccess = await canOrganizationAccessTask(dbEnv.mockDb, TASK_ID, ORG_CODEXE);
    expect(canOrgAccess).toBe(false);
  });

  // 8. Accepted delegation grants Codexe task access
  it("8. Accepted delegation grants Codexe task access", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");

    await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_CODEXE,
    });

    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, TASK_ID, USER_CODEXE);
    expect(ctx?.relationship).toBe("DIRECT_DELEGATE");
    expect(ctx?.canViewTask).toBe(true);
    expect(ctx?.canModifyTask).toBe(true);

    const canOrgAccess = await canOrganizationAccessTask(dbEnv.mockDb, TASK_ID, ORG_CODEXE);
    expect(canOrgAccess).toBe(true);
  });

  // 9. Customer remains masked for Codexe
  it("9. Customer remains masked for Codexe", async () => {
    const createRes = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!createRes.ok) throw new Error("Create failed");

    await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: createRes.data.id,
      actorUserId: USER_CODEXE,
    });

    const ctx = await getTaskRelationshipContext(dbEnv.mockDb, TASK_ID, USER_CODEXE);
    expect(ctx?.canViewCustomer).toBe(false);
  });

  // 10. Codexe can then delegate to 3rd party
  it("10. Codexe can then delegate to 3rd party", async () => {
    const hop1 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!hop1.ok) throw new Error("Hop 1 create failed");

    await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: hop1.data.id,
      actorUserId: USER_CODEXE,
    });

    const hop2 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_CODEXE,
      targetOrgId: ORG_3RD_PARTY,
      parentDelegationId: hop1.data.id,
    });

    expect(hop2.ok).toBe(true);
    if (hop2.ok) {
      expect(hop2.data.delegatedByOrgId).toBe(ORG_CODEXE);
      expect(hop2.data.delegatedToOrgId).toBe(ORG_3RD_PARTY);
      expect(hop2.data.parentDelegationId).toBe(hop1.data.id);
      expect(hop2.data.status).toBe("pending");
    }
  });

  // 11. 3rd party receives its own incoming pending delegation
  it("11. 3rd party receives its own incoming pending delegation", async () => {
    const hop1 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!hop1.ok) throw new Error("Hop 1 create failed");
    await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: hop1.data.id,
      actorUserId: USER_CODEXE,
    });

    const hop2 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_CODEXE,
      targetOrgId: ORG_3RD_PARTY,
      parentDelegationId: hop1.data.id,
    });
    if (!hop2.ok) throw new Error("Hop 2 create failed");

    // Codexe (the delegating org) sees its pending child; the 3rd party is not a neighbour yet.
    const listCodexe = await listPrivacyScopedDelegations(dbEnv.mockDb, { taskId: TASK_ID, actorUserId: USER_CODEXE });
    expect(listCodexe.ok).toBe(true);
    if (!listCodexe.ok) return;
    const pendingChild = listCodexe.data.find((d) => d.delegatedToOrgId === ORG_3RD_PARTY);
    expect(pendingChild?.status).toBe("pending");

    const list3rd = await listPrivacyScopedDelegations(dbEnv.mockDb, { taskId: TASK_ID, actorUserId: USER_3RD_PARTY });
    expect(list3rd.ok).toBe(false);
  });

  // 12. Ajay's can receive a pending delegation at the next hop
  it("12. Ajay's can receive a pending delegation at the next hop", async () => {
    const hop1 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!hop1.ok) throw new Error("Hop 1 create failed");
    await acceptTaskDelegation(dbEnv.mockDb, { taskId: TASK_ID, delegationId: hop1.data.id, actorUserId: USER_CODEXE });

    const hop2 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_CODEXE,
      targetOrgId: ORG_3RD_PARTY,
      parentDelegationId: hop1.data.id,
    });
    if (!hop2.ok) throw new Error("Hop 2 create failed");
    await acceptTaskDelegation(dbEnv.mockDb, { taskId: TASK_ID, delegationId: hop2.data.id, actorUserId: USER_3RD_PARTY });

    const hop3 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_3RD_PARTY,
      targetOrgId: ORG_AJAY,
      parentDelegationId: hop2.data.id,
    });

    expect(hop3.ok).toBe(true);
    if (!hop3.ok) return;
    expect(hop3.data.delegatedByOrgId).toBe(ORG_3RD_PARTY);
    expect(hop3.data.delegatedToOrgId).toBe(ORG_AJAY);
    expect(hop3.data.status).toBe("pending");

    const list3rd = await listPrivacyScopedDelegations(dbEnv.mockDb, { taskId: TASK_ID, actorUserId: USER_3RD_PARTY });
    expect(list3rd.ok).toBe(true);
    if (list3rd.ok) {
      expect(list3rd.data.find((d) => d.delegatedToOrgId === ORG_AJAY)?.status).toBe("pending");
    }
    const listAjay = await listPrivacyScopedDelegations(dbEnv.mockDb, { taskId: TASK_ID, actorUserId: USER_AJAY });
    expect(listAjay.ok).toBe(false);
  });

  // 13. Unrelated organizations cannot see pending requests
  it("13. Unrelated organizations cannot see pending requests", async () => {
    await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });

    const listUnrelated = await listPrivacyScopedDelegations(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_UNRELATED,
    });

    expect(listUnrelated.ok).toBe(false);
    if (!listUnrelated.ok) {
      expect(listUnrelated.code).toBe("NOT_AUTHORIZED");
    }
  });

  // 14. Revoked delegations cannot be accepted
  it("14. Revoked delegations cannot be accepted", async () => {
    const hop1 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!hop1.ok) throw new Error("Hop 1 create failed");

    await revokeTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: hop1.data.id,
      actorUserId: USER_APPLE,
    });

    const acceptRes = await acceptTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      delegationId: hop1.data.id,
      actorUserId: USER_CODEXE,
    });

    expect(acceptRes.ok).toBe(false);
    if (!acceptRes.ok) {
      expect(acceptRes.code).toBe("DELEGATION_ALREADY_REVOKED");
    }
  });

  // 15. No cloned task is created
  it("15. No cloned task is created throughout the full multi-hop lifecycle", async () => {
    const initialTaskCount = dbEnv.tasksStore.size;
    expect(initialTaskCount).toBe(1);

    // Hop 1: Apple -> Codexe (Pending -> Accepted)
    const hop1 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_APPLE,
      targetOrgId: ORG_CODEXE,
    });
    if (!hop1.ok) throw new Error("Hop 1 create failed");
    await acceptTaskDelegation(dbEnv.mockDb, { taskId: TASK_ID, delegationId: hop1.data.id, actorUserId: USER_CODEXE });

    // Hop 2: Codexe -> 3rd party (Pending -> Accepted)
    const hop2 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_CODEXE,
      targetOrgId: ORG_3RD_PARTY,
      parentDelegationId: hop1.data.id,
    });
    if (!hop2.ok) throw new Error("Hop 2 create failed");
    await acceptTaskDelegation(dbEnv.mockDb, { taskId: TASK_ID, delegationId: hop2.data.id, actorUserId: USER_3RD_PARTY });

    // Hop 3: 3rd party -> Ajay's (Pending -> Accepted)
    const hop3 = await createTaskDelegation(dbEnv.mockDb, {
      taskId: TASK_ID,
      actorUserId: USER_3RD_PARTY,
      targetOrgId: ORG_AJAY,
      parentDelegationId: hop2.data.id,
    });
    if (!hop3.ok) throw new Error("Hop 3 create failed");
    await acceptTaskDelegation(dbEnv.mockDb, { taskId: TASK_ID, delegationId: hop3.data.id, actorUserId: USER_AJAY });

    // Verify task count is STILL 1
    expect(dbEnv.tasksStore.size).toBe(1);
    expect(dbEnv.delegationsStore.size).toBe(3);
  });
});
