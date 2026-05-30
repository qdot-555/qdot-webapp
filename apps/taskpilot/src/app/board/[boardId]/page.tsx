import { redirect } from "next/navigation";
import { getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks, profiles, customers, taskWorklogs, comments } from "@/db/schema";
import { eq, asc, and, sql } from "drizzle-orm";
import BoardClient from "./BoardClient";
import { normalizeTaskAddMode } from "@/lib/board-task-add-mode";

export default async function BoardPage(context: {
  readonly params: Promise<{ readonly boardId: string }>;
  readonly searchParams: Promise<{ readonly settings?: string | string[] }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { boardId } = await context.params;
  const sp = await context.searchParams;
  const settingsRaw = sp.settings;
  const settingsParam = Array.isArray(settingsRaw) ? settingsRaw[0] : settingsRaw;
  const autoOpenSettingsTab =
    settingsParam === "move-rules" || settingsParam === "task-creation"
      ? (settingsParam as "move-rules" | "task-creation")
      : undefined;

  const boardRow = (await db
    .select({
      id: boards.id,
      name: boards.name,
      orgId: boards.orgId,
      workspaceId: boards.workspaceId,
      taskAddMode: boards.taskAddMode,
    })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1))[0];

  if (!boardRow) {
    redirect("/board");
  }

  const cols = await db
    .select({
      id: columns.id,
      name: columns.name,
      position: columns.position,
      quickAddEnabled: columns.quickAddEnabled,
    })
    .from(columns)
    .where(eq(columns.boardId, boardId))
    .orderBy(asc(columns.position));

  const taskWorklogSummary = db
    .select({
      taskId: taskWorklogs.taskId,
      loggedMinutes: sql<number>`coalesce(sum(${taskWorklogs.minutesSpent}), 0)`.as("logged_minutes"),
      worklogCount: sql<number>`count(${taskWorklogs.id})::int`.as("worklog_count"),
    })
    .from(taskWorklogs)
    .groupBy(taskWorklogs.taskId)
    .as("task_worklog_summary");

  const taskCommentSummary = db
    .select({
      taskId: comments.taskId,
      commentCount: sql<number>`count(${comments.id})::int`.as("comment_count"),
    })
    .from(comments)
    .groupBy(comments.taskId)
    .as("task_comment_summary");

  const taskRows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      description: tasks.description,
      columnId: tasks.columnId,
      position: tasks.position,
      priority: tasks.priority,
      assigneeUserId: tasks.assigneeUserId,
      customerId: tasks.customerId,
      dueDate: tasks.dueDate,
      originalEstimateMinutes: tasks.originalEstimateMinutes,
      remainingEstimateMinutes: tasks.remainingEstimateMinutes,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      recurrenceType: tasks.recurrenceType,
      recurrenceConfig: tasks.recurrenceConfig,
      recurrenceTemplateId: tasks.recurrenceTemplateId,
      assigneeDisplayName: profiles.displayName,
      assigneeAvatarUrl: profiles.avatarUrl,
      customerName: customers.customerName,
      loggedMinutes: taskWorklogSummary.loggedMinutes,
      worklogCount: taskWorklogSummary.worklogCount,
      commentCount: taskCommentSummary.commentCount,
    })
    .from(tasks)
    .leftJoin(profiles, eq(profiles.userId, tasks.assigneeUserId))
    .leftJoin(customers, eq(tasks.customerId, customers.id))
    .leftJoin(taskWorklogSummary, eq(taskWorklogSummary.taskId, tasks.id))
    .leftJoin(taskCommentSummary, eq(taskCommentSummary.taskId, tasks.id))
    .where(eq(tasks.boardId, boardId))
    .orderBy(asc(tasks.position));

  const tasksWithAssignee = taskRows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    columnId: t.columnId,
    position: t.position,
    priority: t.priority,
    assigneeUserId: t.assigneeUserId,
    customerId: t.customerId ?? null,
    dueDate: t.dueDate?.toISOString() ?? null,
    originalEstimateMinutes: t.originalEstimateMinutes ?? null,
    remainingEstimateMinutes: t.remainingEstimateMinutes ?? null,
    loggedMinutes: Number(t.loggedMinutes ?? 0),
    worklogCount: Number(t.worklogCount ?? 0),
    commentCount: Number(t.commentCount ?? 0),
    createdAt: t.createdAt?.toISOString() ?? null,
    updatedAt: t.updatedAt?.toISOString() ?? null,
    assigneeDisplayName: t.assigneeDisplayName ?? null,
    assigneeAvatarUrl: t.assigneeAvatarUrl ?? null,
    customerName: t.customerName ?? null,
    recurrenceType: t.recurrenceType ?? null,
    recurrenceConfig: (t.recurrenceConfig ?? null) as Record<string, unknown> | null,
    recurrenceTemplateId: t.recurrenceTemplateId ?? null,
  }));

  return (
    <BoardClient
      boardName={boardRow.name}
      boardId={boardId}
      boardOrgId={boardRow.orgId ?? ctx.activeWorkspace.orgId ?? ""}
      boardWorkspaceId={ctx.activeWorkspace.id}
      columns={cols}
      tasks={tasksWithAssignee}
      currentUserId={ctx.id}
      canManageWorkflow={canManageWorkspace(ctx.activeWorkspace.role)}
      taskAddMode={normalizeTaskAddMode(boardRow.taskAddMode)}
      autoOpenSettingsTab={autoOpenSettingsTab}
    />
  );
}
