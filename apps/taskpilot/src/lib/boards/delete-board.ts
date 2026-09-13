import { db } from "@/data/store";
import {
  boards,
  columns,
  columnTransitions,
  labels,
  taskDelegationHistory,
  tasks,
  taskWorklogs,
} from "@/db/schema";
import { deleteExplorerEntriesForBoard } from "@/lib/files/index-writer";
import { and, eq, ne, sql } from "drizzle-orm";

export type DeleteBoardResult = {
  deletedBoardId: string;
  redirectBoardId: string | null;
};

/**
 * Permanently delete a board and its dependent rows.
 * `columns` / `tasks` / worklogs / delegation history are not always FK-cascaded from boards.
 */
export async function deleteBoardWithDependencies(
  boardId: string,
  workspaceId: string
): Promise<DeleteBoardResult> {
  try {
    await deleteExplorerEntriesForBoard(boardId);
  } catch (explorerErr) {
    console.error("[file-explorer] teardown on board delete failed", explorerErr);
  }

  const [redirect] = await db
    .select({ id: boards.id })
    .from(boards)
    .where(and(eq(boards.workspaceId, workspaceId), ne(boards.id, boardId)))
    .limit(1);

  await db.transaction(async (tx) => {
    await tx
      .delete(taskWorklogs)
      .where(
        sql`${taskWorklogs.taskId} IN (
          SELECT id FROM ${tasks} WHERE ${tasks.boardId} = ${boardId}
        )`
      );

    await tx
      .delete(taskDelegationHistory)
      .where(
        sql`${taskDelegationHistory.taskId} IN (
          SELECT id FROM ${tasks} WHERE ${tasks.boardId} = ${boardId}
        )`
      );

    await tx.delete(tasks).where(eq(tasks.boardId, boardId));

    await tx.delete(columnTransitions).where(eq(columnTransitions.boardId, boardId));
    await tx.delete(labels).where(eq(labels.boardId, boardId));
    await tx.delete(columns).where(eq(columns.boardId, boardId));
    await tx.delete(boards).where(eq(boards.id, boardId));
  });

  return {
    deletedBoardId: boardId,
    redirectBoardId: redirect?.id ?? null,
  };
}
