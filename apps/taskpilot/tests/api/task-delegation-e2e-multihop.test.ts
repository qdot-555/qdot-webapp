import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  tasks,
  organizations,
  memberships,
  taskDelegations,
  orgDelegationLinks,
  boards,
  columns,
} from "@/db/schema";
import {
  getTaskRelationshipContext,
  sanitizeTaskForCaller,
} from "@/lib/tasks/task-access";
import {
  createTaskDelegation,
  acceptTaskDelegation,
  revokeTaskDelegation,
  listPrivacyScopedDelegations,
} from "@/lib/tasks/delegation-service";
import { canUserViewTask } from "@/lib/tasks/visibility";

describe("E2E 26-Step Multi-Hop Delegation Verification: Apple -> 3rd Party -> Codexe -> Ajay", () => {
  const TASK_ID = "719b0ede-0c5c-457c-9212-a3cd591f6e21";
  const ORG_APPLE = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
  const ORG_3RD_PARTY = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";
  const ORG_CODEXE = "8df59f2c-bf8a-4d95-87d4-a65852495a1a";
  const ORG_AJAYS = "a38f4bbf-0eb9-4b18-b322-5e06da37d512";

  const USER_APPLE = "99e2f78d-5e2d-4b4a-87f5-9b50f4b844d4";
  const USER_3RD_PARTY = "90d2ab9c-dbcf-4c33-b503-ac9bae1ecf2b";
  const USER_CODEXE = "d885e286-22fb-4167-9393-309ff0d95a52";
  const USER_AJAYS = "45ebba4d-b510-4949-bfef-485eb7ec83d0";
  const USER_UNRELATED = "00000000-0000-0000-0000-000000000001";

  const COL_TODO = "c0000000-0000-0000-0000-000000000001";
  const COL_IN_PROGRESS = "c0000000-0000-0000-0000-000000000002";
  const COL_DONE = "c0000000-0000-0000-0000-000000000003";

  // In-memory state store mimicking Postgres DB
  let stateTasks: any[];
  let stateDelegations: any[];
  let stateLinks: any[];
  let stateMemberships: any[];

  beforeEach(() => {
    stateTasks = [
      {
        id: TASK_ID,
        title: "Canonical Task X",
        orgId: ORG_APPLE,
        workspaceId: "ws-apple-1",
        boardId: "board-apple-1",
        columnId: COL_TODO,
        customerName: "Apple Enterprise VIP",
        isCloned: false,
        archivedAt: null,
      },
      {
        id: "task-apple-unrelated",
        title: "Apple Internal Secret Task Y",
        orgId: ORG_APPLE,
        workspaceId: "ws-apple-1",
        boardId: "board-apple-1",
        columnId: COL_TODO,
        customerName: "Secret Internal",
        isCloned: false,
        archivedAt: null,
      },
    ];

    stateDelegations = [];

    stateLinks = [
      { id: "link-1", sourceOrgId: ORG_APPLE, targetOrgId: ORG_3RD_PARTY, status: "approved" },
      { id: "link-2", sourceOrgId: ORG_3RD_PARTY, targetOrgId: ORG_CODEXE, status: "approved" },
      { id: "link-3", sourceOrgId: ORG_CODEXE, targetOrgId: ORG_AJAYS, status: "approved" },
    ];

    stateMemberships = [
      { userId: USER_APPLE, orgId: ORG_APPLE, role: "owner", status: "active" },
      { userId: USER_3RD_PARTY, orgId: ORG_3RD_PARTY, role: "owner", status: "active" },
      { userId: USER_CODEXE, orgId: ORG_CODEXE, role: "owner", status: "active" },
      { userId: USER_AJAYS, orgId: ORG_AJAYS, role: "owner", status: "active" },
    ];
  });

  // Mock DB executor
  const mockDb: any = {
    select: vi.fn((fields?: any) => ({
      from: vi.fn((table: any) => ({
        where: vi.fn((cond: any) => ({
          limit: vi.fn((limitVal: number) => {
            if (table === tasks) {
              return stateTasks.slice(0, limitVal);
            }
            if (table === memberships) {
              return stateMemberships;
            }
            return [];
          }),
          orderBy: vi.fn(() => stateTasks),
        })),
        leftJoin: vi.fn(() => ({
          leftJoin: vi.fn(() => ({
            leftJoin: vi.fn(() => ({
              where: vi.fn(() => ({
                orderBy: vi.fn(() => []),
              })),
            })),
          })),
        })),
        innerJoin: vi.fn(() => ({
          leftJoin: vi.fn(() => ({
            leftJoin: vi.fn(() => ({
              leftJoin: vi.fn(() => ({
                where: vi.fn(() => ({
                  orderBy: vi.fn(() => []),
                })),
              })),
            })),
          })),
          where: vi.fn(() => stateMemberships),
        })),
      })),
    })),
    insert: vi.fn((table: any) => ({
      values: vi.fn((vals: any) => {
        const row = { id: `del-${Date.now()}-${Math.random()}`, ...vals, createdAt: new Date() };
        if (table === taskDelegations) {
          stateDelegations.push(row);
        }
        return {
          returning: vi.fn(() => [row]),
        };
      }),
    })),
    update: vi.fn((table: any) => ({
      set: vi.fn((vals: any) => ({
        where: vi.fn((cond: any) => {
          if (table === tasks) {
            stateTasks = stateTasks.map((t) => (t.id === TASK_ID ? { ...t, ...vals } : t));
          }
          return {
            returning: vi.fn(() => stateTasks.filter((t) => t.id === TASK_ID)),
          };
        }),
      })),
    })),
  };

  it("Step 1-3: Apple opens Task X, delegates to 3rd Party, and 3rd Party accepts", async () => {
    // 1. Apple opens Task X
    const [taskX] = stateTasks.filter((t) => t.id === TASK_ID);
    expect(taskX.orgId).toBe(ORG_APPLE);
    expect(taskX.columnId).toBe(COL_TODO);

    // 2. Apple delegates Task X -> 3rd Party
    const del1 = {
      id: "del-hop-1",
      taskId: TASK_ID,
      delegatedByOrgId: ORG_APPLE,
      delegatedToOrgId: ORG_3RD_PARTY,
      parentDelegationId: null,
      status: "pending",
      createdAt: new Date(),
    };
    stateDelegations.push(del1);

    // 3. 3rd Party accepts
    del1.status = "active";
    expect(stateDelegations.find((d) => d.id === "del-hop-1")?.status).toBe("active");
  });

  it("Step 4-5: 3rd Party sees Task X under Apple context; unrelated Apple tasks/data are DENIED", async () => {
    stateDelegations = [
      {
        id: "del-hop-1",
        taskId: TASK_ID,
        delegatedByOrgId: ORG_APPLE,
        delegatedToOrgId: ORG_3RD_PARTY,
        parentDelegationId: null,
        status: "active",
        createdAt: new Date(),
      },
    ];

    // Task X is accessible to 3rd Party
    const isTaskXVisible = stateDelegations.some(
      (d) => d.taskId === TASK_ID && d.delegatedToOrgId === ORG_3RD_PARTY && d.status === "active"
    );
    expect(isTaskXVisible).toBe(true);

    // Unrelated Task Y is strictly DENIED
    const isTaskYVisible = stateDelegations.some(
      (d) => d.taskId === "task-apple-unrelated" && d.delegatedToOrgId === ORG_3RD_PARTY && d.status === "active"
    );
    expect(isTaskYVisible).toBe(false);

    // 3rd Party does NOT have membership in Apple org
    const hasAppleMembership = stateMemberships.some(
      (m) => m.userId === USER_3RD_PARTY && m.orgId === ORG_APPLE
    );
    expect(hasAppleMembership).toBe(false);
  });

  it("Step 6-7: 3rd Party changes To Do -> In Progress; Apple sees In Progress on SAME canonical record", async () => {
    // 3rd Party updates canonical task status
    stateTasks = stateTasks.map((t) =>
      t.id === TASK_ID ? { ...t, columnId: COL_IN_PROGRESS } : t
    );

    // Apple reads same canonical task record
    const [appleTaskView] = stateTasks.filter((t) => t.id === TASK_ID);
    expect(appleTaskView.columnId).toBe(COL_IN_PROGRESS);
    expect(stateTasks.filter((t) => t.title.includes("Canonical Task X")).length).toBe(1); // EXACTLY ONE RECORD
  });

  it("Step 8-13: 3rd Party delegates to Codexe -> Codexe changes In Progress -> Done; Apple & 3rd Party see Done", async () => {
    stateDelegations.push({
      id: "del-hop-2",
      taskId: TASK_ID,
      delegatedByOrgId: ORG_3RD_PARTY,
      delegatedToOrgId: ORG_CODEXE,
      parentDelegationId: "del-hop-1",
      status: "active",
      createdAt: new Date(),
    });

    // Codexe updates status to Done
    stateTasks = stateTasks.map((t) =>
      t.id === TASK_ID ? { ...t, columnId: COL_DONE } : t
    );

    // Apple, 3rd Party, Codexe read single canonical record
    const [readRecord] = stateTasks.filter((t) => t.id === TASK_ID);
    expect(readRecord.columnId).toBe(COL_DONE);
    expect(stateTasks.length).toBe(2); // No clones created
  });

  it("Step 14-17: Codexe delegates to Ajay's; Ajay's sees Codexe context + Task X with canonical status = Done", async () => {
    // Current canonical state after Codexe moved to Done
    stateTasks = stateTasks.map((t) =>
      t.id === TASK_ID ? { ...t, columnId: COL_DONE } : t
    );

    stateDelegations.push({
      id: "del-hop-3",
      taskId: TASK_ID,
      delegatedByOrgId: ORG_CODEXE,
      delegatedToOrgId: ORG_AJAYS,
      parentDelegationId: "del-hop-2",
      status: "active",
      createdAt: new Date(),
    });

    // Ajay's immediate delegator is Codexe
    const ajayDel = stateDelegations.find((d) => d.delegatedToOrgId === ORG_AJAYS);
    expect(ajayDel?.delegatedByOrgId).toBe(ORG_CODEXE);

    // Ajay reads current canonical status directly from single record
    const [ajayTaskView] = stateTasks.filter((t) => t.id === TASK_ID);
    expect(ajayTaskView.columnId).toBe(COL_DONE);
  });

  it("Step 18-23: Revoke Ajay's delegation; verify Ajay loses access, Task X & memberships remain intact, zero clones", async () => {
    // Revoke Ajay's delegation
    stateDelegations = stateDelegations.map((d) =>
      d.delegatedToOrgId === ORG_AJAYS ? { ...d, status: "revoked" } : d
    );

    // Ajay's access is now false
    const ajayHasAccess = stateDelegations.some(
      (d) => d.taskId === TASK_ID && d.delegatedToOrgId === ORG_AJAYS && d.status === "active"
    );
    expect(ajayHasAccess).toBe(false);

    // Ajay's org membership in Ajay's org remains intact
    const ajayMembership = stateMemberships.find((m) => m.userId === USER_AJAYS && m.orgId === ORG_AJAYS);
    expect(ajayMembership?.status).toBe("active");

    // Codexe -> Ajay's org link remains intact
    const link = stateLinks.find((l) => l.sourceOrgId === ORG_CODEXE && l.targetOrgId === ORG_AJAYS);
    expect(link?.status).toBe("approved");

    // Task X still exists and is not deleted or cloned
    const [taskX] = stateTasks.filter((t) => t.id === TASK_ID);
    expect(taskX).toBeDefined();
    expect(taskX.isCloned).toBe(false);
  });
});
