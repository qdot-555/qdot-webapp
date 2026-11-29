import { redirect } from "next/navigation";
import {
  getUserContext,
  canManageWorkspace,
  canViewAllTasks,
  validateWorkspaceAccess,
} from "@/lib/auth";
import { db } from "@/data/store";
import { countVisibleConversationMessages } from "@/lib/conversation/audience";
import { boards, columns, tasks, taskWorklogs, memberships, profiles, organizations, invitations, taskEscalations, contractorRoster, taskDelegations, workspaces } from "@/db/schema";
import { eq, asc, desc, sql, and, or, inArray, isNotNull, isNull } from "drizzle-orm";
import BoardClient from "./BoardClient";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { WorkspaceSwitchRedirect } from "@/components/workspace/WorkspaceSwitchRedirect";
import { normalizeTaskAddMode } from "@/lib/board-task-add-mode";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import {
  canUserViewEscalation,
  filterVisibleCollaboratorsForTier,
  filterVisibleAssigneesForTier,
} from "@/lib/tasks/collaborators";
import { liveDelegationEdgeCondition, restrictTasksWhere, taskAssigneeVisibilityCondition } from "@/lib/tasks/visibility";
import { excludeArchivedClonesCondition } from "@/lib/tasks/clone-exclusion";
import { buildScopedInviterMap } from "@/lib/tasks/hop-by-hop";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { loadDelegatedBoardProjection } from "@/lib/tasks/delegated-board";
import { loadCollaborationCardSummaries } from "@/lib/tasks/collaboration-card-summary";

function firstSearchParam(
  value: string | string[] | undefined
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function BoardPage(context: {
  readonly params: Promise<{ readonly boardId: string }>;
  readonly searchParams: Promise<{
    readonly settings?: string | string[];
    readonly task?: string | string[];
  }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { boardId } = await context.params;
  const sp = await context.searchParams;
  const settingsParam = firstSearchParam(sp.settings);
  const taskParam = firstSearchParam(sp.task);
  const arrivedViaTaskLink = Boolean(taskParam);
  const autoOpenSettingsTab =
    settingsParam === "move-rules" || settingsParam === "task-creation"
      ? (settingsParam as "move-rules" | "task-creation")
      : undefined;

  // Resolve board without active-workspace filter so we can distinguish
  // "wrong workspace (switch)" vs "no membership" vs "missing board".
  const boardRow = (await db
    .select({
      id: boards.id,
      name: boards.name,
      orgId: boards.orgId,
      workspaceId: boards.workspaceId,
      taskAddMode: boards.taskAddMode,
      kind: boards.kind,
    })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1))[0];

  if (!boardRow) {
    return (
      <BoardAccessDenied
        reason="not_found"
        resource={arrivedViaTaskLink ? "task" : "board"}
      />
    );
  }

  if (!boardRow.workspaceId) {
    return (
      <BoardAccessDenied
        reason="no_access"
        resource={arrivedViaTaskLink ? "task" : "board"}
        boardName={boardRow.name}
      />
    );
  }

  // 1. Check direct workspace access for normal members
  let isCollaboratorProjection = false;
  let boardWorkspace = await validateWorkspaceAccess(
    ctx.id,
    boardRow.workspaceId
  );

  // 2. If user is not a member of the board's workspace:
  if (!boardWorkspace) {
    // A collaborator (not a member of the board's workspace) opens the board as its restricted
    // projection: only the tasks delegated to its active organization, never the real board.
    const projection = await loadDelegatedBoardProjection(db, {
      userId: ctx.id,
      callerOrgId: ctx.activeWorkspace.orgId,
      boardId,
    });
    if (projection) {
      redirect(`/collaborations/board/${boardId}${taskParam ? `?task=${encodeURIComponent(taskParam)}` : ""}`);
    }

    // No board name: someone outside the owner's workspace does not learn it from a URL.
    return (
      <BoardAccessDenied
        reason="no_access"
        resource={arrivedViaTaskLink ? "task" : "board"}
      />
    );
  }

  if (boardWorkspace.role === "collaborator" && !isCollaboratorProjection) {
    isCollaboratorProjection = true;
  }

  // Normal workspace switch check (bypassed for collaborator projections):
  if (!isCollaboratorProjection && boardRow.workspaceId !== ctx.activeWorkspace.id) {
    const returnPath = taskParam
      ? `/board/${boardId}?task=${encodeURIComponent(taskParam)}`
      : `/board/${boardId}`;
    return (
      <WorkspaceSwitchRedirect
        switchUrl={`/api/workspaces/${boardRow.workspaceId}/switch?redirect=${encodeURIComponent(returnPath)}`}
      />
    );
  }

  // A collaboration board is a partnership's board: it opens as one (owner or partner view).
  if (boardRow.kind === "collaboration") {
    redirect(`/collaborations/board/${boardId}${taskParam ? `?task=${encodeURIComponent(taskParam)}` : ""}`);
  }

  const cols = await db
    .select({
      id: columns.id,
      name: columns.name,
      position: columns.position,
      quickAddEnabled: columns.quickAddEnabled,
      columnKind: columns.columnKind,
    })
    .from(columns)
    .where(eq(columns.boardId, boardId))
    .orderBy(asc(columns.position));

  const restrictedToAssigned = !canViewAllTasks(boardWorkspace.role);
  // For all users viewing a board, only show tasks natively created in this workspace,
  // preventing delegated/mirrored legacy clone copies from surfacing on the active board.
  const baseBoardFilter = and(eq(tasks.boardId, boardId), excludeArchivedClonesCondition());

  const taskVisibilityWhere = restrictTasksWhere({
    role: boardWorkspace.role,
    userId: ctx.id,
    base: baseBoardFilter,
  });

  const taskRows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      columnId: tasks.columnId,
      position: tasks.position,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
      originalEstimateMinutes: tasks.originalEstimateMinutes,
      remainingEstimateMinutes: tasks.remainingEstimateMinutes,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      completedAt: tasks.completedAt,
      recurrenceType: tasks.recurrenceType,
      recurrenceConfig: tasks.recurrenceConfig,
      recurrenceTemplateId: tasks.recurrenceTemplateId,
    })
    .from(tasks)
    .where(taskVisibilityWhere)
    .orderBy(asc(tasks.position));

  const activeOrgId = isCollaboratorProjection
    ? ctx.activeWorkspace.orgId
    : boardRow.orgId ?? ctx.activeWorkspace.orgId ?? null;

  const taskIds = taskRows.map((t) => t.id);

  const collaboratorsByTaskId = new Map();

  const [
    customersByTaskId,
    assigneesByTaskId,
    rawEscalationRows,
    worklogRows,
    conversationRows,
    activeDelegationRows,
  ] = await Promise.all([
    loadTaskCustomersByTaskIds(db, taskIds),
    loadTaskAssigneesByTaskIds(db, taskIds),
    taskIds.length > 0
      ? db
          .select({
            id: taskEscalations.id,
            taskId: taskEscalations.taskId,
            recipientUserId: taskEscalations.recipientUserId,
            escalatedByUserId: taskEscalations.escalatedByUserId,
            urgencyLevel: taskEscalations.urgencyLevel,
            status: taskEscalations.status,
            createdAt: taskEscalations.createdAt,
          })
          .from(taskEscalations)
          .where(
            and(
              inArray(taskEscalations.taskId, taskIds),
              or(
                eq(taskEscalations.escalatedByUserId, ctx.id),
                eq(taskEscalations.recipientUserId, ctx.id)
              )
            )
          )
          .orderBy(desc(taskEscalations.createdAt))
      : Promise.resolve([]),
    taskIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            taskId: taskWorklogs.taskId,
            loggedMinutes: sql<number>`coalesce(sum(${taskWorklogs.minutesSpent}), 0)`.as("logged_minutes"),
            worklogCount: sql<number>`count(${taskWorklogs.id})::int`.as("worklog_count"),
          })
          .from(taskWorklogs)
          .where(inArray(taskWorklogs.taskId, taskIds))
          .groupBy(taskWorklogs.taskId),
    // Counted as this viewer may read them (audience and delegation boundaries).
    countVisibleConversationMessages(db, { userId: ctx.id, taskIds }),
    taskIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            taskId: taskDelegations.taskId,
            delegatedByOrgId: taskDelegations.delegatedByOrgId,
            delegatedToOrgId: taskDelegations.delegatedToOrgId,
          })
          .from(taskDelegations)
          .where(
            and(
              inArray(taskDelegations.taskId, taskIds),
              eq(taskDelegations.status, "active"),
              liveDelegationEdgeCondition(taskDelegations.id),
              activeOrgId
                ? or(
                    eq(taskDelegations.delegatedByOrgId, activeOrgId),
                    eq(taskDelegations.delegatedToOrgId, activeOrgId)
                  )
                : sql`1=1`
            )
          ),
  ]);

  const partnerOrgIds = Array.from(
    new Set(
      activeDelegationRows
        .map((d) => (d.delegatedByOrgId === activeOrgId ? d.delegatedToOrgId : d.delegatedByOrgId))
        .filter(Boolean) as string[]
    )
  );

  const partnerOrgRows =
    partnerOrgIds.length > 0
      ? await db
          .select({ id: organizations.id, name: organizations.name })
          .from(organizations)
          .where(inArray(organizations.id, partnerOrgIds))
      : [];

  const partnerOrgNameMap = new Map(partnerOrgRows.map((o) => [o.id, o.name]));

  const activeDelegationsByTaskId = new Map<string, typeof activeDelegationRows>();
  for (const d of activeDelegationRows) {
    const list = activeDelegationsByTaskId.get(d.taskId) ?? [];
    list.push(d);
    activeDelegationsByTaskId.set(d.taskId, list);
  }
  const worklogsByTaskId = new Map(worklogRows.map((w) => [w.taskId, w]));
  const conversationCountByTaskId = conversationRows;

  let delegatorInfo: {
    userId: string;
    displayName: string;
    orgName?: string;
    email?: string;
    phoneNumber?: string;
  } | null = null;
  let isSubCollaborator = false;

  if (boardWorkspace.role === "collaborator") {
    const membershipConditions = [
      eq(memberships.userId, ctx.id),
      eq(memberships.status, "active"),
    ];
    if (activeOrgId) {
      membershipConditions.push(
        or(
          eq(memberships.workspaceId, ctx.activeWorkspace.id),
          eq(memberships.orgId, activeOrgId)
        )!
      );
    } else {
      membershipConditions.push(eq(memberships.workspaceId, ctx.activeWorkspace.id));
    }

    const [membershipRow] = await db
      .select({
        invitedByUserId: memberships.invitedByUserId,
      })
      .from(memberships)
      .where(and(...membershipConditions))
      .limit(1);

    const inviterId = membershipRow?.invitedByUserId;
    if (inviterId) {
      const inviterConditions = [
        eq(memberships.userId, inviterId),
        eq(memberships.status, "active"),
      ];
      if (activeOrgId) {
        inviterConditions.push(
          or(
            eq(memberships.workspaceId, ctx.activeWorkspace.id),
            eq(memberships.orgId, activeOrgId)
          )!
        );
      } else {
        inviterConditions.push(eq(memberships.workspaceId, ctx.activeWorkspace.id));
      }

      const [inviterMembership] = await db
        .select({ role: memberships.role, orgId: memberships.orgId })
        .from(memberships)
        .where(and(...inviterConditions))
        .limit(1);

      isSubCollaborator = inviterMembership?.role === "collaborator";

      const [inviterProfile] = await db
        .select({
          userId: profiles.userId,
          displayName: profiles.displayName,
          email: profiles.email,
          phoneNumber: profiles.phoneNumber,
        })
        .from(profiles)
        .where(eq(profiles.userId, inviterId))
        .limit(1);

      const [inviterOrg] = activeOrgId
        ? await db
            .select({ name: organizations.name })
            .from(organizations)
            .where(eq(organizations.id, activeOrgId))
            .limit(1)
        : [undefined];

      if (inviterProfile) {
        delegatorInfo = {
          userId: inviterProfile.userId,
          displayName:
            inviterProfile.displayName ??
            inviterProfile.email?.split("@")[0] ??
            "Contractor",
          orgName: inviterOrg?.name ?? inviterProfile.displayName ?? undefined,
          email: inviterProfile.email ?? undefined,
          phoneNumber: inviterProfile.phoneNumber ?? undefined,
        };
      }
    }

    // If still no delegatorInfo, find the org owner of the current board workspace
    if (!delegatorInfo && activeOrgId) {
      const [orgRow] = await db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, activeOrgId))
        .limit(1);
      const [ownerMember] = await db
        .select({
          userId: profiles.userId,
          displayName: profiles.displayName,
          email: profiles.email,
          phoneNumber: profiles.phoneNumber,
        })
        .from(memberships)
        .innerJoin(profiles, eq(profiles.userId, memberships.userId))
        .where(
          and(
            eq(memberships.orgId, activeOrgId),
            eq(memberships.role, "owner"),
            eq(memberships.status, "active")
          )
        )
        .limit(1);

      if (ownerMember) {
        delegatorInfo = {
          userId: ownerMember.userId,
          displayName: ownerMember.displayName ?? ownerMember.email?.split("@")[0] ?? "Contractor",
          orgName: orgRow?.name ?? ownerMember.displayName ?? undefined,
          email: ownerMember.email ?? undefined,
          phoneNumber: ownerMember.phoneNumber ?? undefined,
        };
      }
    }
  }

  const orgMembershipConditions = [
    eq(memberships.status, "active"),
  ];
  if (activeOrgId) {
    orgMembershipConditions.push(
      or(
        eq(memberships.workspaceId, ctx.activeWorkspace.id),
        eq(memberships.orgId, activeOrgId)
      )!
    );
  } else {
    orgMembershipConditions.push(eq(memberships.workspaceId, ctx.activeWorkspace.id));
  }

  const orgMembershipRows = await db
    .select({
      userId: memberships.userId,
      invitedByUserId: memberships.invitedByUserId,
      role: memberships.role,
    })
    .from(memberships)
    .where(and(...orgMembershipConditions));

  const regularOrgMemberIds = new Set(
    orgMembershipRows
      .filter((m) => m.role === "owner" || m.role === "admin" || m.role === "member")
      .map((m) => m.userId)
  );

  const collaboratorInvitedByMap = await buildScopedInviterMap(db, activeOrgId ? [activeOrgId] : [], [ctx.id]);

  const isCollaborator = boardWorkspace.role === "collaborator";

  const delegatorCustomerList = delegatorInfo
    ? [
        {
          id: "delegator-org",
          customerName: delegatorInfo.displayName,
          companyName: delegatorInfo.orgName ?? delegatorInfo.displayName,
          email: delegatorInfo.email ?? null,
          phoneNumber: delegatorInfo.phoneNumber ?? null,
          gstin: null,
        },
      ]
    : [];

  const escalationsByTaskId = new Map<string, typeof rawEscalationRows>();
  for (const esc of rawEscalationRows) {
    if (
      canUserViewEscalation({
        callerUserId: ctx.id,
        isCustomer: false,
        isCollaboratorRole: isCollaborator,
        escalationSenderUserId: esc.escalatedByUserId,
        escalationRecipientUserId: esc.recipientUserId,
        regularOrgMemberIds,
      })
    ) {
      const list = escalationsByTaskId.get(esc.taskId) ?? [];
      list.push(esc);
      escalationsByTaskId.set(esc.taskId, list);
    }
  }

  // The 🤝 chip on cards: the collaborations this organization started from each task. Owners and
  // admins only: members and viewers see their tasks, nothing of the collaborations.
  const collaborationSummaries = restrictedToAssigned
    ? new Map<string, never>()
    : await loadCollaborationCardSummaries(db, {
        taskIds: taskRows.map((t) => t.id),
        viewerOrgId: ctx.activeWorkspace.orgId,
      });

  const tasksWithAssignee = taskRows.map((t) => {
    const baseAssignees = assigneesByTaskId.get(t.id) ?? [];
    const rawCollaborators = collaboratorsByTaskId.get(t.id) ?? [];
    const taskEscs = escalationsByTaskId.get(t.id) ?? [];
    const isEscalationRecipient = taskEscs.some((e) => e.recipientUserId === ctx.id);
    const isEscalated = !t.completedAt && isEscalationRecipient;
    const recipientEsc = taskEscs.find((e) => e.recipientUserId === ctx.id);
    const escalationUrgency = isEscalated ? (recipientEsc?.urgencyLevel ?? "urgent") : null;
    const escalationCount = isEscalated ? taskEscs.filter((e) => e.recipientUserId === ctx.id).length : 0;
    
    // Determine visible collaborators based on role / tier:
    const collaborators = filterVisibleCollaboratorsForTier({
      collaborators: rawCollaborators,
      currentUserId: ctx.id,
      isCollaboratorRole: isCollaborator,
      isSubCollaborator,
      delegatorUserId: delegatorInfo?.userId,
      inviterMap: collaboratorInvitedByMap,
      regularOrgMemberIds,
    });

    // Assignees: ONLY genuine members of the current workspace/org. Collaborators are NEVER assignees.
    const filteredAssignees = baseAssignees.filter((a) => regularOrgMemberIds.has(a.userId));

    // For any collaborator (Contractor 2, Contractor 3, ...), their customer is ALWAYS Contractor N-1 (delegatorCustomerList).
    // They never see the upstream creator's actual client customers.
    const taskCustomers = isCollaborator
      ? delegatorCustomerList
      : (customersByTaskId.get(t.id) ?? []);

    const wl = worklogsByTaskId.get(t.id);

    const taskDelegationsForCaller = activeDelegationsByTaskId.get(t.id) ?? [];
    let delegationLabel: string | null = null;
    if (taskDelegationsForCaller.length > 0) {
      const incoming = taskDelegationsForCaller.find((d) => d.delegatedToOrgId === activeOrgId);
      const outgoing = taskDelegationsForCaller.filter((d) => d.delegatedByOrgId === activeOrgId);
      if (incoming) {
        const partnerName = partnerOrgNameMap.get(incoming.delegatedByOrgId);
        delegationLabel = partnerName ? `Delegated by ${partnerName}` : "Delegated";
      } else if (outgoing.length === 1) {
        const partnerName = partnerOrgNameMap.get(outgoing[0].delegatedToOrgId);
        delegationLabel = partnerName ? `Delegated to ${partnerName}` : "Delegated";
      } else if (outgoing.length > 1) {
        delegationLabel = `Delegated to ${outgoing.length} partners`;
      } else {
        delegationLabel = "Delegated";
      }
    }

    return {
      id: t.id,
      title: t.title,
      description: t.description,
      columnId: t.columnId,
      position: t.position,
      priority: t.priority,
      assignees: filteredAssignees,
      collaborators,
      customers: taskCustomers,
      dueDate: t.dueDate?.toISOString() ?? null,
      originalEstimateMinutes: t.originalEstimateMinutes ?? null,
      remainingEstimateMinutes: t.remainingEstimateMinutes ?? null,
      loggedMinutes: Number(wl?.loggedMinutes ?? 0),
      worklogCount: Number(wl?.worklogCount ?? 0),
      conversationMessageCount: conversationCountByTaskId.get(t.id) ?? 0,
      isEscalated,
      isEscalationRecipient,
      escalationUrgency,
      escalationCount,
      createdAt: t.createdAt?.toISOString() ?? null,
      updatedAt: t.updatedAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      recurrenceType: t.recurrenceType ?? null,
      recurrenceConfig: (t.recurrenceConfig ?? null) as Record<string, unknown> | null,
      recurrenceTemplateId: t.recurrenceTemplateId ?? null,
      isDelegated: taskDelegationsForCaller.length > 0,
      delegationLabel,
      collaborationSummary: collaborationSummaries.get(t.id) ?? null,
    };
  });

  return (
    <BoardClient
      key={boardId}
      boardName={boardRow.name}
      boardId={boardId}
      boardOrgId={boardRow.orgId ?? ctx.activeWorkspace.orgId ?? ""}
      boardWorkspaceId={ctx.activeWorkspace.id}
      workspaceName={ctx.activeWorkspace.name}
      boardOrgName={boardRow.orgId ? undefined : ctx.activeWorkspace.name}
      columns={cols}
      tasks={tasksWithAssignee}
      currentUserId={ctx.id}
      currentUserRole={boardWorkspace.role}
      delegatorInfo={delegatorInfo}
      canManageWorkflow={canManageWorkspace(ctx.activeWorkspace.role)}
      restrictedToAssigned={restrictedToAssigned}
      taskAddMode={normalizeTaskAddMode(boardRow.taskAddMode)}
      autoOpenSettingsTab={autoOpenSettingsTab}
    />
  );
}
