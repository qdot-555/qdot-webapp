import { db } from "@/data/store";
import { boards, tasks } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Resolves the workspace id segment used in delegation storage paths (matches PATCH validation).
 */
export async function getDelegationWorkspaceSegmentForTask(taskId: string): Promise<{
  workspaceSegment: string;
  boardId: string;
} | null> {
  const [taskRow] = await db
    .select({
      boardId: tasks.boardId,
      workspaceId: tasks.workspaceId,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!taskRow) return null;

  let effectiveWorkspaceId = taskRow.workspaceId as string | null;
  if (!effectiveWorkspaceId) {
    const [b] = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, taskRow.boardId))
      .limit(1);
    effectiveWorkspaceId = b?.workspaceId ?? null;
  }

  return {
    workspaceSegment: effectiveWorkspaceId ?? "no-workspace",
    boardId: taskRow.boardId as string,
  };
}
