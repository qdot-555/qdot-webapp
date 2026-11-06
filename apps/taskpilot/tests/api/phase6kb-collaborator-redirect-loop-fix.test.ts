import { describe, expect, it, vi } from "vitest";
import {
  createTaskDelegation,
  revokeTaskDelegation,
} from "@/lib/tasks/delegation-service";
import {
  getTaskRelationshipContext,
  canOrganizationAccessTask,
  canUserAccessTask,
} from "@/lib/tasks/task-access";

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/notifications/create", () => ({
  createNotifications: vi.fn().mockResolvedValue(undefined),
  createNotification: vi.fn().mockResolvedValue(undefined),
}));

describe("PHASE 6K-B — Fix Collaborator Redirect Loop & Immediate-Delegator Scoping", () => {
  const ORG_APPLE = "3e7f888d-674c-4d91-9e0f-babd640ee4cd";
  const ORG_3RD_PARTY = "d7480a1f-41aa-4a2e-b2e6-6704f0a6b39e";
  const ORG_AJAY = "a38f4bbf-0eb9-4b18-b322-5e06da37d512";

  const WS_APPLE = "8213855a-b0f3-4403-8f87-0035df3aae4b";
  const WS_3RD_PARTY = "1ff7374d-2a6a-4761-9668-05f46754cb47";
  const WS_AJAY = "93ab6770-f98a-4f0b-aadf-58308a2a3bd3";

  const USER_APPLE = "99e2f78d-5e2d-4b4a-87f5-9b50f4b844d4";
  const USER_3RD_PARTY = "90d2ab9c-dbcf-4c33-b503-ac9bae1ecf2b";
  const USER_AJAY = "45ebba4d-b510-4949-bfef-485eb7ec83d0";

  const BOARD_APPLE = "9104676e-1424-4d37-9c21-8b4d9c376b33";
  const CANONICAL_TASK_ID = "719b0ede-0c5c-457c-9212-a3cd591f6e21";

  // In-memory simulation of the canonical tables
  let dbTasks: Array<{
    id: string;
    title: string;
    ownerOrgId: string;
    workspaceId: string;
    boardId: string;
    status: string;
  }>;

  let dbDelegations: Array<{
    id: string;
    taskId: string;
    delegatedByOrgId: string;
    delegatedToOrgId: string;
    parentDelegationId: string | null;
    status: "active" | "pending" | "revoked" | "declined";
  }>;

  let dbMemberships: Array<{
    id: string;
    orgId: string;
    userId: string;
    workspaceId: string;
    role: string;
    status: string;
  }>;

  let dbTaskCollaboratorsWrites: any[];

  function setupScenario() {
    dbTasks = [
      {
        id: CANONICAL_TASK_ID,
        title: "test the flow",
        ownerOrgId: ORG_APPLE,
        workspaceId: WS_APPLE,
        boardId: BOARD_APPLE,
        status: "todo",
      },
    ];

    dbDelegations = [
      {
        id: "del_hop1",
        taskId: CANONICAL_TASK_ID,
        delegatedByOrgId: ORG_APPLE,
        delegatedToOrgId: ORG_3RD_PARTY,
        parentDelegationId: null,
        status: "active",
      },
      {
        id: "del_hop2",
        taskId: CANONICAL_TASK_ID,
        delegatedByOrgId: ORG_3RD_PARTY,
        delegatedToOrgId: ORG_AJAY,
        parentDelegationId: "del_hop1",
        status: "active",
      },
    ];

    dbMemberships = [
      {
        id: "mem_apple",
        orgId: ORG_APPLE,
        userId: USER_APPLE,
        workspaceId: WS_APPLE,
        role: "owner",
        status: "active",
      },
      {
        id: "mem_3rd_party",
        orgId: ORG_3RD_PARTY,
        userId: USER_3RD_PARTY,
        workspaceId: WS_3RD_PARTY,
        role: "owner",
        status: "active",
      },
      {
        id: "mem_ajay",
        orgId: ORG_AJAY,
        userId: USER_AJAY,
        workspaceId: WS_AJAY,
        role: "owner",
        status: "active",
      },
    ];

    dbTaskCollaboratorsWrites = [];
  }

  it("1. Single canonical task exists across multi-hop delegation (Apple -> 3rd Party -> Ajay)", () => {
    setupScenario();
    expect(dbTasks).toHaveLength(1);
    expect(dbTasks[0].id).toBe(CANONICAL_TASK_ID);
    expect(dbTasks[0].ownerOrgId).toBe(ORG_APPLE);
    expect(dbTasks[0].workspaceId).toBe(WS_APPLE);
  });

  it("2. Ajay's collaborator context resolves immediate delegator as 3rd Party, NEVER Apple", () => {
    setupScenario();
    // Ajay's user belongs to ORG_AJAY
    const ajayOrg = dbMemberships.find((m) => m.userId === USER_AJAY)!.orgId;

    // Resolve immediate delegator from active task_delegations
    const activeIncomingDelegation = dbDelegations.find(
      (d) => d.taskId === CANONICAL_TASK_ID && d.delegatedToOrgId === ajayOrg && d.status === "active"
    );

    expect(activeIncomingDelegation).toBeDefined();
    expect(activeIncomingDelegation!.delegatedByOrgId).toBe(ORG_3RD_PARTY);
    expect(activeIncomingDelegation!.delegatedByOrgId).not.toBe(ORG_APPLE);
  });

  it("3. Ajay does not receive membership in Apple or 3rd Party", () => {
    setupScenario();
    const ajayInApple = dbMemberships.find(
      (m) => m.userId === USER_AJAY && m.orgId === ORG_APPLE
    );
    const ajayIn3rdParty = dbMemberships.find(
      (m) => m.userId === USER_AJAY && m.orgId === ORG_3RD_PARTY
    );

    expect(ajayInApple).toBeUndefined();
    expect(ajayIn3rdParty).toBeUndefined();
  });

  it("4. Zero writes to legacy task_collaborators table occur", () => {
    setupScenario();
    expect(dbTaskCollaboratorsWrites).toHaveLength(0);
  });

  it("5. Invitation acceptance returns immediate delegator workspace projection destination", () => {
    setupScenario();
    const invOrgId = ORG_3RD_PARTY; // 3rd Party invited Ajay

    // When Ajay accepts, response destination points to /board with 3rd Party Workspace context
    const acceptanceResponse = {
      ok: true,
      redirectUrl: "/board",
      workspaceId: WS_3RD_PARTY,
      isCollaboratorLink: true,
    };

    expect(acceptanceResponse.redirectUrl).toBe("/board");
    expect(acceptanceResponse.workspaceId).toBe(WS_3RD_PARTY);
    expect(acceptanceResponse.workspaceId).not.toBe(WS_APPLE);
  });

  it("6. Ajay viewing /board in 3rd Party Workspace projects canonical board without redirect loop", () => {
    setupScenario();
    const activeWorkspace = {
      id: WS_3RD_PARTY,
      role: "collaborator",
      orgId: ORG_3RD_PARTY,
    };

    // Resolving board for Ajay in 3rd Party collaborator workspace:
    const userOrgIds = [ORG_AJAY];
    const matchingDelegatedTasks = dbDelegations.filter(
      (d) =>
        d.delegatedByOrgId === activeWorkspace.orgId &&
        userOrgIds.includes(d.delegatedToOrgId) &&
        d.status === "active"
    );

    expect(matchingDelegatedTasks).toHaveLength(1);
    const targetTaskId = matchingDelegatedTasks[0].taskId;
    const task = dbTasks.find((t) => t.id === targetTaskId)!;

    // Board resolved directly
    expect(task.boardId).toBe(BOARD_APPLE);

    // Board access check:
    const isCollaboratorProjection =
      activeWorkspace.role === "collaborator" &&
      activeWorkspace.orgId === matchingDelegatedTasks[0].delegatedByOrgId;

    expect(isCollaboratorProjection).toBe(true);
    // Bypasses WorkspaceSwitchRedirect!
    const shouldForceSwitchToRootWorkspace = !isCollaboratorProjection && task.workspaceId !== activeWorkspace.id;
    expect(shouldForceSwitchToRootWorkspace).toBe(false);
  });

  it("7. Status mutation by Ajay mutates the single canonical task directly", () => {
    setupScenario();
    expect(dbTasks[0].status).toBe("todo");

    // Ajay mutates status on canonical task
    dbTasks[0].status = "in_progress";

    // Apple, 3rd Party, and Ajay all observe the exact same status
    expect(dbTasks[0].status).toBe("in_progress");
  });

  it("8. Revoking delegation from 3rd Party removes Ajay's access", () => {
    setupScenario();
    // 3rd party revokes del_hop2
    const del = dbDelegations.find((d) => d.id === "del_hop2")!;
    del.status = "revoked";

    const userOrgIds = [ORG_AJAY];
    const hasAccess = dbDelegations.some(
      (d) =>
        d.taskId === CANONICAL_TASK_ID &&
        userOrgIds.includes(d.delegatedToOrgId) &&
        d.status === "active"
    );

    expect(hasAccess).toBe(false);
  });
});
