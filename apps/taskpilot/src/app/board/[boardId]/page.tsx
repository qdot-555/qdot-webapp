import { redirect } from "next/navigation";
import {
  getUserContext,
  canManageWorkspace,
  canViewAllTasks,
  validateWorkspaceAccess,
} from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks, taskWorklogs, taskConversationMessages, memberships, profiles, organizations, invitations, taskEscalations } from "@/db/schema";
import { eq, asc, desc, sql, and, or, inArray, isNotNull } from "drizzle-orm";
import BoardClient from "./BoardClient";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { normalizeTaskAddMode } from "@/lib/board-task-add-mode";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { loadTaskCollaboratorsByTaskIds, canUserViewEscalation } from "@/lib/tasks/collaborators";
import { restrictTasksWhere, taskAssigneeVisibilityCondition } from "@/lib/tasks/visibility";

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

  const boardWorkspace = await validateWorkspaceAccess(
    ctx.id,
    boardRow.workspaceId
  );

  if (!boardWorkspace) {
    return (
      <BoardAccessDenied
        reason="no_access"
        resource={arrivedViaTaskLink ? "task" : "board"}
        boardName={boardRow.name}
      />
    );
  }

  if (boardWorkspace.role === "collaborator") {
    const hasTasksOnBoard = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.boardId, boardId),
          taskAssigneeVisibilityCondition(ctx.id)
        )
      )
      .limit(1);

    if (hasTasksOnBoard.length === 0) {
      return (
        <BoardAccessDenied
          reason="no_access"
          resource={arrivedViaTaskLink ? "task" : "board"}
          boardName={boardRow.name}
        />
      );
    }
  }

  // User has access but is in a different active workspace — switch then reload.
  if (boardRow.workspaceId !== ctx.activeWorkspace.id) {
    const returnPath = taskParam
      ? `/board/${boardId}?task=${encodeURIComponent(taskParam)}`
      : `/board/${boardId}`;
    redirect(
      `/api/workspaces/${boardRow.workspaceId}/switch?redirect=${encodeURIComponent(returnPath)}`
    );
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
  const taskVisibilityWhere = restrictTasksWhere({
    role: boardWorkspace.role,
    userId: ctx.id,
    base: eq(tasks.boardId, boardId),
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
      delegatedFromTaskId: tasks.delegatedFromTaskId,
      delegatedFromOrgId: tasks.delegatedFromOrgId,
    })
    .from(tasks)
    .where(taskVisibilityWhere)
    .orderBy(asc(tasks.position));

  const activeOrgId = boardRow.orgId ?? ctx.activeWorkspace.orgId ?? null;

  const taskIds = taskRows.map((t) => t.id);

  const [
    customersByTaskId,
    assigneesByTaskId,
    collaboratorsByTaskId,
    rawEscalationRows,
    worklogRows,
    conversationRows,
  ] = await Promise.all([
    loadTaskCustomersByTaskIds(db, taskIds),
    loadTaskAssigneesByTaskIds(db, taskIds),
    loadTaskCollaboratorsByTaskIds(db, taskIds),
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
    taskIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            taskId: taskConversationMessages.taskId,
            conversationMessageCount: sql<number>`count(${taskConversationMessages.id})::int`.as(
              "conversation_message_count"
            ),
          })
          .from(taskConversationMessages)
          .where(inArray(taskConversationMessages.taskId, taskIds))
          .groupBy(taskConversationMessages.taskId),
  ]);

  const worklogsByTaskId = new Map(worklogRows.map((w) => [w.taskId, w]));
  const conversationCountByTaskId = new Map(
    conversationRows.map((c) => [c.taskId, Number(c.conversationMessageCount ?? 0)])
  );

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

  const collaboratorInvitedByMap = new Map<string, string>();
  for (const m of orgMembershipRows) {
    if (m.invitedByUserId) {
      collaboratorInvitedByMap.set(m.userId, m.invitedByUserId);
    }
  }

  if (activeOrgId) {
    const orgInvitations = await db
      .select({
        acceptedByUserId: invitations.acceptedByUserId,
        invitedByUserId: invitations.invitedByUserId,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, activeOrgId),
          isNotNull(invitations.acceptedByUserId),
          isNotNull(invitations.invitedByUserId)
        )
      );
    for (const inv of orgInvitations) {
      if (inv.acceptedByUserId && inv.invitedByUserId && !collaboratorInvitedByMap.has(inv.acceptedByUserId)) {
        collaboratorInvitedByMap.set(inv.acceptedByUserId, inv.invitedByUserId);
      }
    }
  }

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
    let collaborators: typeof rawCollaborators;
    if (!isCollaborator) {
      // Main owner / org member (Tier 1): ONLY sees direct collaborators (invited by regular org members or direct org members).
      // Sub-collaborators (e.g. ajay invited by 3rd party) are HIDDEN.
      collaborators = rawCollaborators.filter((c) => {
        if (c.userId === ctx.id) return false;
        const inviter = collaboratorInvitedByMap.get(c.userId);
        if (inviter && !regularOrgMemberIds.has(inviter)) {
          return false;
        }
        return true;
      });
    } else if (isSubCollaborator && delegatorInfo) {
      // Sub-collaborator (Tier 3+): sees only collaborators they invited (excluding themselves and inviter).
      collaborators = rawCollaborators.filter((c) => {
        if (c.userId === ctx.id || c.userId === delegatorInfo.userId) return false;
        const inviter = collaboratorInvitedByMap.get(c.userId);
        return inviter === ctx.id;
      });
    } else {
      // Direct collaborator (Tier 2, e.g. 3rd party): sees collaborators invited by them.
      collaborators = rawCollaborators.filter((c) => {
        if (c.userId === ctx.id) return false;
        const inviter = collaboratorInvitedByMap.get(c.userId);
        return inviter === ctx.id;
      });
    }

    let filteredAssignees: typeof baseAssignees;
    if (!isCollaborator) {
      // Main owner / org member: only see direct org members as assignees.
      // Collaborators should NEVER be shown in assignees to the main owner.
      filteredAssignees = baseAssignees.filter((a) => regularOrgMemberIds.has(a.userId));
    } else {
      // Collaborator viewing the task:
      // The collaborator themselves is assigned to work on this task.
      const selfCollab = rawCollaborators.find((c) => c.userId === ctx.id);
      const hasSelf = baseAssignees.some((a) => a.userId === ctx.id);
      const withSelf = selfCollab && !hasSelf
        ? [
            ...baseAssignees,
            {
              userId: selfCollab.userId,
              displayName: selfCollab.displayName,
              avatarUrl: selfCollab.avatarUrl ?? null,
              isUpstreamLocked: true,
            },
          ]
        : baseAssignees;

      if (isSubCollaborator && delegatorInfo) {
        // Sub-collaborator (Tier 3+): sees only themselves and direct delegator in assignees.
        filteredAssignees = withSelf.filter(
          (a) => a.userId === ctx.id || a.userId === delegatorInfo.userId
        );
      } else {
        filteredAssignees = withSelf;
      }
    }

    // For any collaborator (Contractor 2, Contractor 3, ...), their customer is ALWAYS Contractor N-1 (delegatorCustomerList).
    // They never see the upstream creator's actual client customers.
    const taskCustomers = isCollaborator
      ? delegatorCustomerList
      : (customersByTaskId.get(t.id) ?? []);

    const wl = worklogsByTaskId.get(t.id);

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
      delegatedFromTaskId: t.delegatedFromTaskId ?? null,
      delegatedFromOrgId: t.delegatedFromOrgId ?? null,
      isDelegated: Boolean(t.delegatedFromTaskId || t.delegatedFromOrgId),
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
