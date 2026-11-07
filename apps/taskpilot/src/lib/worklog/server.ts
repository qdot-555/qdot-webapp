import { and, desc, eq, sql } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";
import { db } from "@/data/store";
import { boards, profiles, taskWorklogs, tasks } from "@/db/schema";
import { canWriteInWorkspace, validateWorkspaceAccess, type WorkspaceContext } from "@/lib/auth";
import { canUserViewTask } from "@/lib/tasks/visibility";

type TaskRow = InferSelectModel<typeof tasks>;

export type TaskTimeSummary = {
  originalEstimateMinutes: number | null;
  remainingEstimateMinutes: number | null;
  loggedMinutes: number;
  worklogCount: number;
};

export type TaskWorklogListItem = {
  id: string;
  taskId: string;
  authorUserId: string;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
  startedAt: string;
  minutesSpent: number;
  description: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TaskAccessContext = {
  task: Pick<
    TaskRow,
    | "id"
    | "orgId"
    | "workspaceId"
    | "boardId"
    | "originalEstimateMinutes"
    | "remainingEstimateMinutes"
  >;
  workspace: WorkspaceContext | null;
};

/**
 * Resolve workspace membership for a task and enforce assignee-scoped visibility.
 * Returns null when the task is missing, the user lacks workspace access, or
 * (for member/viewer) the user is not an assignee.
 */
export async function getTaskAccessContext(
  taskId: string,
  userId: string
): Promise<TaskAccessContext | null> {
  const [task] = await db
    .select({
      id: tasks.id,
      orgId: tasks.orgId,
      workspaceId: tasks.workspaceId,
      boardId: tasks.boardId,
      originalEstimateMinutes: tasks.originalEstimateMinutes,
      remainingEstimateMinutes: tasks.remainingEstimateMinutes,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) return null;

  let effectiveWorkspaceId = task.workspaceId;
  if (!effectiveWorkspaceId) {
    const [board] = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, task.boardId))
      .limit(1);
    effectiveWorkspaceId = board?.workspaceId ?? null;
  }

  if (!effectiveWorkspaceId) {
    return { task, workspace: null };
  }

  let workspace = await validateWorkspaceAccess(userId, effectiveWorkspaceId);
  if (!workspace) {
    const canView = await canUserViewTask(db, { taskId, userId });
    if (!canView) return null;
    workspace = {
      workspaceId: effectiveWorkspaceId,
      workspaceName: "Delegated Workspace",
      role: "collaborator",
      workspaceType: "organization",
      orgId: task.orgId ?? null,
    };
  } else {
    const canView = await canUserViewTask(db, {
      taskId,
      userId,
      role: workspace.role,
    });
    if (!canView) return null;
  }

  return {
    task: {
      ...task,
      workspaceId: effectiveWorkspaceId,
    },
    workspace,
  };
}

/** `orgId`: only that organization's hours (a collaboration task's side; see collaboration-time.ts). */
export async function getTaskTimeSummary(taskId: string, orgId?: string): Promise<TaskTimeSummary | null> {
  const [row] = await db
    .select({
      originalEstimateMinutes: tasks.originalEstimateMinutes,
      remainingEstimateMinutes: tasks.remainingEstimateMinutes,
      loggedMinutes: sql<number>`coalesce(sum(${taskWorklogs.minutesSpent}), 0)`,
      worklogCount: sql<number>`count(${taskWorklogs.id})::int`,
    })
    .from(tasks)
    .leftJoin(taskWorklogs, orgId ? and(eq(taskWorklogs.taskId, tasks.id), eq(taskWorklogs.orgId, orgId)) : eq(taskWorklogs.taskId, tasks.id))
    .where(eq(tasks.id, taskId))
    .groupBy(tasks.id)
    .limit(1);

  if (!row) return null;

  return {
    originalEstimateMinutes: row.originalEstimateMinutes ?? null,
    remainingEstimateMinutes: row.remainingEstimateMinutes ?? null,
    loggedMinutes: Number(row.loggedMinutes ?? 0),
    worklogCount: Number(row.worklogCount ?? 0),
  };
}

export async function listTaskWorklogs(taskId: string, orgId?: string): Promise<TaskWorklogListItem[]> {
  const rows = await db
    .select({
      id: taskWorklogs.id,
      taskId: taskWorklogs.taskId,
      authorUserId: taskWorklogs.authorUserId,
      authorDisplayName: profiles.displayName,
      authorAvatarUrl: profiles.avatarUrl,
      startedAt: taskWorklogs.startedAt,
      minutesSpent: taskWorklogs.minutesSpent,
      description: taskWorklogs.description,
      createdAt: taskWorklogs.createdAt,
      updatedAt: taskWorklogs.updatedAt,
    })
    .from(taskWorklogs)
    .leftJoin(profiles, eq(profiles.userId, taskWorklogs.authorUserId))
    .where(orgId ? and(eq(taskWorklogs.taskId, taskId), eq(taskWorklogs.orgId, orgId)) : eq(taskWorklogs.taskId, taskId))
    .orderBy(desc(taskWorklogs.startedAt), desc(taskWorklogs.createdAt));

  return rows.map((row) => ({
    id: row.id,
    taskId: row.taskId,
    authorUserId: row.authorUserId,
    authorDisplayName: row.authorDisplayName ?? null,
    authorAvatarUrl: row.authorAvatarUrl ?? null,
    startedAt: row.startedAt.toISOString(),
    minutesSpent: row.minutesSpent,
    description: row.description ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export function assertCanWrite(workspace: WorkspaceContext | null): boolean {
  return workspace ? canWriteInWorkspace(workspace.role) : true;
}

export async function getTaskWorklogContext(taskId: string, worklogId: string) {
  const [row] = await db
    .select({
      id: taskWorklogs.id,
      taskId: taskWorklogs.taskId,
      minutesSpent: taskWorklogs.minutesSpent,
      orgId: taskWorklogs.orgId,
    })
    .from(taskWorklogs)
    .where(and(eq(taskWorklogs.id, worklogId), eq(taskWorklogs.taskId, taskId)))
    .limit(1);

  return row ?? null;
}

export async function syncTaskRemainingEstimateFromWorklogs(taskId: string, orgId?: string): Promise<TaskTimeSummary | null> {
  const summary = await getTaskTimeSummary(taskId, orgId);
  if (!summary) return null;

  if (summary.originalEstimateMinutes == null) {
    return summary;
  }

  const remainingEstimateMinutes = Math.max(0, summary.originalEstimateMinutes - summary.loggedMinutes);

  await db
    .update(tasks)
    .set({
      remainingEstimateMinutes,
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, taskId));

  return {
    ...summary,
    remainingEstimateMinutes,
  };
}
