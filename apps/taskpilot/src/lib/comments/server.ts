import { asc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { comments, profiles } from "@/db/schema";
import { canManageWorkspace } from "@/lib/auth";
import { getTaskAccessContext, assertCanWrite, type TaskAccessContext } from "@/lib/worklog/server";

export type TaskCommentItem = {
  id: string;
  taskId: string;
  authorUserId: string;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
  body: string;
  createdAt: string;
  updatedAt: string | null;
};

export async function listTaskComments(taskId: string): Promise<TaskCommentItem[]> {
  const rows = await db
    .select({
      id: comments.id,
      taskId: comments.taskId,
      authorUserId: comments.authorUserId,
      body: comments.body,
      createdAt: comments.createdAt,
      updatedAt: comments.updatedAt,
      authorDisplayName: profiles.displayName,
      authorAvatarUrl: profiles.avatarUrl,
    })
    .from(comments)
    .leftJoin(profiles, eq(profiles.userId, comments.authorUserId))
    .where(eq(comments.taskId, taskId))
    .orderBy(asc(comments.createdAt));

  return rows.map((r) => ({
    id: r.id,
    taskId: r.taskId,
    authorUserId: r.authorUserId,
    authorDisplayName: r.authorDisplayName ?? null,
    authorAvatarUrl: r.authorAvatarUrl ?? null,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt?.toISOString() ?? null,
  }));
}

export async function assertCommentAuthor(
  commentId: string,
  userId: string
): Promise<{ id: string; taskId: string; authorUserId: string; body: string } | null> {
  const [row] = await db
    .select({
      id: comments.id,
      taskId: comments.taskId,
      authorUserId: comments.authorUserId,
      body: comments.body,
    })
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1);
  if (!row || row.authorUserId !== userId) return null;
  return row;
}

/** Author or workspace manager (matches RLS comments_delete). */
export async function assertCanDeleteComment(
  commentId: string,
  userId: string,
  access: TaskAccessContext
): Promise<{ id: string; taskId: string; authorUserId: string; body: string } | null> {
  const [row] = await db
    .select({
      id: comments.id,
      taskId: comments.taskId,
      authorUserId: comments.authorUserId,
      body: comments.body,
    })
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1);
  if (!row || row.taskId !== access.task.id) return null;
  if (row.authorUserId === userId) return row;
  if (access.workspace && canManageWorkspace(access.workspace.role)) return row;
  return null;
}

export { getTaskAccessContext, assertCanWrite };
