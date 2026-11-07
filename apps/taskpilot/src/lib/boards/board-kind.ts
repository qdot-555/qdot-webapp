import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { boards, tasks } from "@/db/schema";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";

/**
 * Ordinary boards only. A collaboration board (migration 0077) holds one collaboration subtask
 * and is reached through that subtask, never listed with the organization's boards.
 */
export function standardBoardCondition() {
  return eq(boards.kind, "standard");
}

/**
 * A collaboration board's columns are changed only through the collaboration (both organizations,
 * creator rules: lib/tasks/collaboration-columns.ts). The ordinary board column and workflow
 * routes answer this instead of writing. Null for every other board.
 */
export async function collaborationBoardWriteRefusal(boardId: string): Promise<NextResponse | null> {
  const [board] = await db.select({ kind: boards.kind }).from(boards).where(eq(boards.id, boardId)).limit(1);
  if (board?.kind !== "collaboration") return null;
  return NextResponse.json(
    { ok: false, error: "Change this collaboration's columns from the collaboration itself" },
    { status: 409 }
  );
}

/**
 * Where the organization that started a collaboration opens it: the task it collaborates from,
 * on that task's board, as any task opens (its collaborations open from there). Never the
 * collaboration as a task of its own. Null when `taskId` is not a collaboration started by
 * `viewerOrgId`. (A collaboration board opens as the partnership's board.)
 */
export async function delegatingSideHref(params: { taskId: string; viewerOrgId: string | null }) {
  if (!params.viewerOrgId) return null;
  const [task] = await db
    .select({ id: tasks.id, orgId: tasks.orgId, parentTaskId: tasks.parentTaskId })
    .from(tasks)
    .where(eq(tasks.id, params.taskId))
    .limit(1);
  if (!task?.parentTaskId || task.orgId !== params.viewerOrgId) return null;
  const [parent] = await db
    .select({ id: tasks.id, boardId: tasks.boardId, orgId: tasks.orgId })
    .from(tasks)
    .where(eq(tasks.id, task.parentTaskId))
    .limit(1);
  if (!parent) return null;
  // The original is the organization's own task, or one a partner shared with it.
  return parent.orgId === params.viewerOrgId
    ? `/board/${parent.boardId}?task=${encodeURIComponent(parent.id)}`
    : delegatedBoardTaskHref(parent.boardId, parent.id);
}
