import { redirect } from "next/navigation";
import {
  getUserContext,
  canManageWorkspace,
  canViewAllTasks,
  validateWorkspaceAccess,
} from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks, taskWorklogs, taskConversationMessages } from "@/db/schema";
import { eq, asc, inArray, sql } from "drizzle-orm";
import BoardClient from "./BoardClient";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { normalizeTaskAddMode } from "@/lib/board-task-add-mode";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import { loadTaskAssigneesByTaskIds } from "@/lib/tasks/assignees";
import { restrictTasksWhere } from "@/lib/tasks/visibility";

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
    })
    .from(tasks)
    .where(taskVisibilityWhere)
    .orderBy(asc(tasks.position));

  const taskIds = taskRows.map((t) => t.id);

  const [customersByTaskId, assigneesByTaskId, worklogRows, conversationRows] = await Promise.all([
    loadTaskCustomersByTaskIds(db, taskIds),
    loadTaskAssigneesByTaskIds(db, taskIds),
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

  const tasksWithAssignee = taskRows.map((t) => {
    const wl = worklogsByTaskId.get(t.id);
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      columnId: t.columnId,
      position: t.position,
      priority: t.priority,
      assignees: assigneesByTaskId.get(t.id) ?? [],
      customers: customersByTaskId.get(t.id) ?? [],
      dueDate: t.dueDate?.toISOString() ?? null,
      originalEstimateMinutes: t.originalEstimateMinutes ?? null,
      remainingEstimateMinutes: t.remainingEstimateMinutes ?? null,
      loggedMinutes: Number(wl?.loggedMinutes ?? 0),
      worklogCount: Number(wl?.worklogCount ?? 0),
      conversationMessageCount: conversationCountByTaskId.get(t.id) ?? 0,
      createdAt: t.createdAt?.toISOString() ?? null,
      updatedAt: t.updatedAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
      recurrenceType: t.recurrenceType ?? null,
      recurrenceConfig: (t.recurrenceConfig ?? null) as Record<string, unknown> | null,
      recurrenceTemplateId: t.recurrenceTemplateId ?? null,
    };
  });

  return (
    <BoardClient
      key={boardId}
      boardName={boardRow.name}
      boardId={boardId}
      boardOrgId={boardRow.orgId ?? ctx.activeWorkspace.orgId ?? ""}
      boardWorkspaceId={ctx.activeWorkspace.id}
      columns={cols}
      tasks={tasksWithAssignee}
      currentUserId={ctx.id}
      canManageWorkflow={canManageWorkspace(ctx.activeWorkspace.role)}
      restrictedToAssigned={restrictedToAssigned}
      taskAddMode={normalizeTaskAddMode(boardRow.taskAddMode)}
      autoOpenSettingsTab={autoOpenSettingsTab}
    />
  );
}
