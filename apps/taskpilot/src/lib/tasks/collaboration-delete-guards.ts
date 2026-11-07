import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { boards, taskDelegations, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { COLLABORATION_BOARD_KIND } from "@/lib/tasks/collaboration-service";

// Nothing is deleted once organizations have collaborated: the subtask, its board, the task it
// came from and both organizations stay as the record (design D8). The database backs the task
// rule up: tasks.parent_task_id has no ON DELETE action.

/**
 * Why a task may not be deleted, or null when it may. A collaboration subtask, and a task that
 * has collaborations, are kept as the record that the organizations worked together.
 */
export async function collaborationDeleteBlock(db: DbExecutor, taskId: string): Promise<string | null> {
  const [row] = await db
    .select({ parentTaskId: tasks.parentTaskId })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (row?.parentTaskId) {
    return "This task is a collaboration between two organizations and is kept as a record. Stop the collaboration instead.";
  }
  const [child] = await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.parentTaskId, taskId)).limit(1);
  if (child) return "This task has collaborations and is kept as a record of them.";
  return null;
}

/** Why a board may not be deleted, or null when it may (see collaborationDeleteBlock). */
export async function collaborationBoardDeleteBlock(db: DbExecutor, boardId: string): Promise<string | null> {
  const [board] = await db.select({ kind: boards.kind }).from(boards).where(eq(boards.id, boardId)).limit(1);
  if (board?.kind === COLLABORATION_BOARD_KIND) {
    return "This board belongs to a collaboration and is kept as a record.";
  }
  const [linked] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.boardId, boardId),
        or(
          isNotNull(tasks.parentTaskId),
          sql`exists (select 1 from ${tasks} c where c.parent_task_id = ${tasks.id})`
        )
      )
    )
    .limit(1);
  if (linked) return "This board has tasks with collaborations, which are kept as a record. Move them first.";
  return null;
}

/**
 * Why an organization may not be deleted, or null when it may: it is a party to a collaboration
 * (it started one, or is the partner on one), whose record the other organization keeps.
 */
export async function collaborationOrgDeleteBlock(db: DbExecutor, orgId: string): Promise<string | null> {
  const [edge] = await db
    .select({ id: taskDelegations.id })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(
      and(
        isNotNull(tasks.parentTaskId),
        or(eq(taskDelegations.delegatedByOrgId, orgId), eq(taskDelegations.delegatedToOrgId, orgId))
      )
    )
    .limit(1);
  if (edge) return "This organization has collaborations with other organizations, which are kept as a record.";
  return null;
}
