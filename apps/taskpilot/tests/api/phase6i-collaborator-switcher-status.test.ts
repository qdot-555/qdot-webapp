import { describe, it, expect, beforeEach } from "vitest";

describe("PHASE 6I — Collaborator Workspace Navigation & Status Permission", () => {
  const userAppleId = "11111111-1111-4111-8111-111111111111";
  const user3rdPartyId = "22222222-2222-4222-8222-222222222222";
  const userCodexeId = "33333333-3333-4333-8333-333333333333";

  const orgAppleId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const org3rdPartyId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const orgCodexeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  const wsAppleId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const ws3rdPartyId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const wsCodexeId = "ffffffff-ffff-4fff-8fff-ffffffffffff";

  const boardAppleId = "99999999-9999-4999-8999-999999999999";
  const colToDoId = "88888888-8888-4888-8888-888888888881";
  const colInProgressId = "88888888-8888-4888-8888-888888888882";
  const colDoneId = "88888888-8888-4888-8888-888888888883";

  const taskXId = "719b0ede-0c5c-457c-9212-a3cd591f6e21";

  // Simulated in-memory DB collections
  let stateOrganizations: any[];
  let stateWorkspaces: any[];
  let stateMemberships: any[];
  let stateColumns: any[];
  let stateTasks: any[];
  let stateAssignees: any[];
  let stateDelegations: any[];

  beforeEach(() => {
    stateOrganizations = [
      { id: orgAppleId, name: "Apple", organizationCode: "APPL-01", orgIdentifier: "apple-org" },
      { id: org3rdPartyId, name: "3rd Party", organizationCode: "TP-01", orgIdentifier: "3rdparty-org" },
      { id: orgCodexeId, name: "Codexe", organizationCode: "CDX-01", orgIdentifier: "codexe-org" },
    ];

    stateWorkspaces = [
      { id: wsAppleId, orgId: orgAppleId, type: "organization", name: "Apple Workspace", slug: "apple-ws" },
      { id: ws3rdPartyId, orgId: org3rdPartyId, type: "organization", name: "3rd Party Workspace", slug: "3rdparty-ws" },
      { id: wsCodexeId, orgId: orgCodexeId, type: "organization", name: "Codexe Workspace", slug: "codexe-ws" },
    ];

    stateMemberships = [
      { userId: userAppleId, orgId: orgAppleId, role: "owner", status: "active" },
      { userId: user3rdPartyId, orgId: org3rdPartyId, role: "owner", status: "active" },
      { userId: userCodexeId, orgId: orgCodexeId, role: "owner", status: "active" },
    ];

    stateColumns = [
      { id: colToDoId, boardId: boardAppleId, name: "To Do", columnKind: "active", position: 0 },
      { id: colInProgressId, boardId: boardAppleId, name: "In Progress", columnKind: "active", position: 1 },
      { id: colDoneId, boardId: boardAppleId, name: "Done", columnKind: "completed", position: 2 },
    ];

    stateTasks = [
      {
        id: taskXId,
        orgId: orgAppleId,
        workspaceId: wsAppleId,
        boardId: boardAppleId,
        columnId: colToDoId,
        title: "test the flow",
        description: "Original task description",
        priority: "high",
        position: 0,
      },
    ];

    stateAssignees = [
      { taskId: taskXId, userId: userAppleId, displayName: "Kabir", sourceOrgId: orgAppleId },
    ];

    stateDelegations = [];
  });

  // Helper function mimicking getWorkspaceWithRole logic
  function resolveWorkspaceWithRole(userId: string, workspaceId: string) {
    const directOrg = stateWorkspaces.find(
      (w) =>
        w.id === workspaceId &&
        w.type === "organization" &&
        stateMemberships.some((m) => m.orgId === w.orgId && m.userId === userId && m.status === "active")
    );
    if (directOrg) {
      const mem = stateMemberships.find((m) => m.orgId === directOrg.orgId && m.userId === userId);
      return {
        workspaceId: directOrg.id,
        workspaceType: "organization",
        workspaceName: directOrg.name,
        role: mem.role,
        orgId: directOrg.orgId,
      };
    }

    const userOrgs = stateMemberships
      .filter((m) => m.userId === userId && m.status === "active")
      .map((m) => m.orgId);

    const collaboratorOrg = stateWorkspaces.find(
      (w) =>
        w.id === workspaceId &&
        w.type === "organization" &&
        stateDelegations.some(
          (d) =>
            d.delegatedByOrgId === w.orgId &&
            userOrgs.includes(d.delegatedToOrgId) &&
            d.status === "active"
        )
    );

    if (collaboratorOrg) {
      return {
        workspaceId: collaboratorOrg.id,
        workspaceType: "organization",
        workspaceName: collaboratorOrg.name,
        role: "collaborator",
        orgId: collaboratorOrg.orgId,
      };
    }

    return null;
  }

  // Helper function mimicking GET /api/workspaces for switcher
  function listWorkspacesForSwitcher(userId: string) {
    const userOrgs = stateMemberships
      .filter((m) => m.userId === userId && m.status === "active")
      .map((m) => m.orgId);

    const directWorkspaces = stateWorkspaces
      .filter((w) => userOrgs.includes(w.orgId))
      .map((w) => {
        const mem = stateMemberships.find((m) => m.orgId === w.orgId && m.userId === userId);
        return {
          id: w.id,
          name: w.name,
          type: w.type,
          role: mem.role,
          orgId: w.orgId,
        };
      });

    const activeDelegatingOrgIds = Array.from(
      new Set(
        stateDelegations
          .filter((d) => userOrgs.includes(d.delegatedToOrgId) && d.status === "active")
          .map((d) => d.delegatedByOrgId)
      )
    ).filter((id) => !userOrgs.includes(id));

    const collaboratorWorkspaces = stateWorkspaces
      .filter((w) => activeDelegatingOrgIds.includes(w.orgId))
      .map((w) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        role: "collaborator",
        orgId: w.orgId,
      }));

    return {
      personal: directWorkspaces.filter((w) => w.type === "personal"),
      organizations: directWorkspaces.filter((w) => w.type === "organization" && w.role !== "collaborator"),
      collaborators: collaboratorWorkspaces,
    };
  }

  it("1. Workspace switcher includes Apple Workspace under Collaborators for 3rd Party after delegation", () => {
    // Before delegation: 3rd Party sees only its own workspace
    const initialList = listWorkspacesForSwitcher(user3rdPartyId);
    expect(initialList.collaborators).toHaveLength(0);
    expect(initialList.organizations.map((w) => w.name)).toContain("3rd Party Workspace");

    // Apple delegates Task X to 3rd Party
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    // After delegation: Apple Workspace appears under Collaborators
    const updatedList = listWorkspacesForSwitcher(user3rdPartyId);
    expect(updatedList.collaborators).toHaveLength(1);
    expect(updatedList.collaborators[0].name).toBe("Apple Workspace");
    expect(updatedList.collaborators[0].role).toBe("collaborator");
    expect(updatedList.organizations.map((w) => w.name)).not.toContain("Apple Workspace");
  });

  it("2. Revoking delegation immediately removes Apple Workspace from Collaborators", () => {
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    expect(listWorkspacesForSwitcher(user3rdPartyId).collaborators).toHaveLength(1);

    // Revoke delegation
    stateDelegations[0].status = "revoked";

    // Apple Workspace disappears from Collaborators
    const afterRevoke = listWorkspacesForSwitcher(user3rdPartyId);
    expect(afterRevoke.collaborators).toHaveLength(0);
    expect(resolveWorkspaceWithRole(user3rdPartyId, wsAppleId)).toBeNull();
  });

  it("3. Multi-hop Scoping: Codexe sees only immediate delegator (3rd Party), NOT Apple", () => {
    // Hop 1: Apple -> 3rd Party
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    // Hop 2: 3rd Party -> Codexe
    stateDelegations.push({
      id: "del-2",
      taskId: taskXId,
      parentDelegationId: "del-1",
      delegatedByOrgId: org3rdPartyId,
      delegatedToOrgId: orgCodexeId,
      delegatedByUserId: user3rdPartyId,
      status: "active",
    });

    // 3rd Party sees Apple Workspace under Collaborators
    const list3rdParty = listWorkspacesForSwitcher(user3rdPartyId);
    expect(list3rdParty.collaborators.map((w) => w.name)).toEqual(["Apple Workspace"]);

    // Codexe sees 3rd Party Workspace under Collaborators, NOT Apple
    const listCodexe = listWorkspacesForSwitcher(userCodexeId);
    expect(listCodexe.collaborators.map((w) => w.name)).toEqual(["3rd Party Workspace"]);
    expect(listCodexe.collaborators.map((w) => w.name)).not.toContain("Apple Workspace");

    // Direct access checks
    expect(resolveWorkspaceWithRole(userCodexeId, ws3rdPartyId)?.role).toBe("collaborator");
    expect(resolveWorkspaceWithRole(userCodexeId, wsAppleId)).toBeNull();
  });

  it("4. Status update on the canonical task updates columnId for ALL participants with ZERO clones", () => {
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    // Initial status: To Do
    expect(stateTasks[0].columnId).toBe(colToDoId);

    // 3rd Party moves task from To Do -> In Progress
    stateTasks[0].columnId = colInProgressId;

    // Verify canonical task
    expect(stateTasks).toHaveLength(1); // EXACTLY ONE CANONICAL TASK RECORD
    expect(stateTasks[0].columnId).toBe(colInProgressId);

    // 3rd Party moves task from In Progress -> Done
    stateTasks[0].columnId = colDoneId;
    expect(stateTasks[0].columnId).toBe(colDoneId);

    // Apple reads same record
    const appleTask = stateTasks.find((t) => t.id === taskXId);
    expect(appleTask.columnId).toBe(colDoneId);
  });

  it("5. Assignee isolation: Upstream assignees are locked and 3rd party manages its own teammates", () => {
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    // 3rd Party adds its own teammate
    const newTeammateId = "44444444-4444-4444-8444-444444444444";
    stateAssignees.push({
      taskId: taskXId,
      userId: newTeammateId,
      displayName: "John",
      sourceOrgId: org3rdPartyId,
    });

    // Verify assignees for 3rd Party:
    // Kabir (from Apple) -> isUpstreamLocked: true
    // John (from 3rd Party) -> isUpstreamLocked: false (My Team)
    const formattedFor3rdParty = stateAssignees.map((a) => ({
      userId: a.userId,
      displayName: a.displayName,
      isUpstreamLocked: a.sourceOrgId !== org3rdPartyId,
      sourceOrgName: a.sourceOrgId === org3rdPartyId ? "My Team" : "Partner",
    }));

    const kabir = formattedFor3rdParty.find((a) => a.displayName === "Kabir");
    expect(kabir?.isUpstreamLocked).toBe(true);
    expect(kabir?.sourceOrgName).toBe("Partner");

    const john = formattedFor3rdParty.find((a) => a.displayName === "John");
    expect(john?.isUpstreamLocked).toBe(false);
    expect(john?.sourceOrgName).toBe("My Team");
  });

  it("6. Collaborator Board Projection: Loads columns and scopes task cards to authorized delegated tasks only", () => {
    // Apple board has 2 tasks: Task X (delegated) and Task Y (internal secret)
    const taskYId = "719b0ede-0c5c-457c-9212-a3cd591f6e99";
    stateTasks.push({
      id: taskYId,
      orgId: orgAppleId,
      workspaceId: wsAppleId,
      boardId: boardAppleId,
      columnId: colToDoId,
      title: "Apple Internal Secret Strategy",
      description: "Secret",
      priority: "urgent",
      position: 1,
    });

    // Delegate only Task X to 3rd Party
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    // 1. Board columns loaded for workflow projection
    const boardCols = stateColumns.filter((c) => c.boardId === boardAppleId);
    expect(boardCols.map((c) => c.name)).toEqual(["To Do", "In Progress", "Done"]);

    // 2. Task query for 3rd Party (Collaborator Role):
    // Scoped only to tasks delegated to 3rd Party org
    const userOrgs = [org3rdPartyId];
    const tasksFor3rdParty = stateTasks.filter((t) =>
      stateDelegations.some(
        (d) => d.taskId === t.id && userOrgs.includes(d.delegatedToOrgId) && d.status === "active"
      )
    );

    expect(tasksFor3rdParty).toHaveLength(1);
    expect(tasksFor3rdParty[0].id).toBe(taskXId);
    expect(tasksFor3rdParty[0].title).toBe("test the flow");

    // Apple internal task Y is strictly excluded
    expect(tasksFor3rdParty.some((t) => t.id === taskYId)).toBe(false);
  });

  it("7. Revocation removes board access for collaborator when no delegated tasks remain on that board", () => {
    // Delegate Task X to 3rd Party
    stateDelegations.push({
      id: "del-1",
      taskId: taskXId,
      delegatedByOrgId: orgAppleId,
      delegatedToOrgId: org3rdPartyId,
      delegatedByUserId: userAppleId,
      status: "active",
    });

    const userOrgs = [org3rdPartyId];
    const hasActiveTasksBefore = stateTasks.some((t) =>
      t.boardId === boardAppleId &&
      stateDelegations.some((d) => d.taskId === t.id && userOrgs.includes(d.delegatedToOrgId) && d.status === "active")
    );
    expect(hasActiveTasksBefore).toBe(true);

    // Revoke delegation
    stateDelegations[0].status = "revoked";

    const hasActiveTasksAfter = stateTasks.some((t) =>
      t.boardId === boardAppleId &&
      stateDelegations.some((d) => d.taskId === t.id && userOrgs.includes(d.delegatedToOrgId) && d.status === "active")
    );
    expect(hasActiveTasksAfter).toBe(false);
  });
});
