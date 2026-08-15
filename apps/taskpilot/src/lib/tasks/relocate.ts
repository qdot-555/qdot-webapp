import { db } from "@/data/store";
import { columns, tasks } from "@/db/schema";
import { completedAtForTransition } from "@/lib/tasks/completion";
import { applyPositions, isRetryableDbError, lockBoardsInOrder } from "@/lib/tasks/move";
import { evaluateRelocate } from "@/lib/tasks/relocate-policy";
import { and, asc, eq, ne } from "drizzle-orm";

type RelocateResult =
  | { ok: true; boardId: string; columnId: string }
  | { ok: false; status: 400 | 403 | 404; error: string };

export async function relocateTaskToBoard(args: {
  taskId: string;
  sourceBoardId: string;
  sourceWorkspaceId: string | null;
  canWriteSource: boolean;
  targetBoardId: string;
  toColumnId?: string;
  canWriteTarget: boolean;
  targetExists: boolean;
  targetWorkspaceId: string | null;
}): Promise<RelocateResult> {
  const targetCols = await db
    .select({
      id: columns.id,
      columnKind: columns.columnKind,
      position: columns.position,
    })
    .from(columns)
    .where(eq(columns.boardId, args.targetBoardId))
    .orderBy(asc(columns.position));

  const decision = evaluateRelocate({
    sourceBoardId: args.sourceBoardId,
    targetBoardId: args.targetBoardId,
    sourceWorkspaceId: args.sourceWorkspaceId,
    targetWorkspaceId: args.targetWorkspaceId,
    canWriteSource: args.canWriteSource,
    canWriteTarget: args.canWriteTarget,
    targetExists: args.targetExists,
    targetColumns: targetCols,
    toColumnId: args.toColumnId,
  });
  if (!decision.ok) return decision;

  const destColumnId = decision.toColumnId;
  const destKind =
    targetCols.find((c) => c.id === destColumnId)?.columnKind ?? "backlog";

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await db.transaction(async (tx) => {
        await lockBoardsInOrder(tx, args.sourceBoardId, args.targetBoardId);

        const [current] = await tx
          .select({
            boardId: tasks.boardId,
            columnId: tasks.columnId,
            completedAt: tasks.completedAt,
          })
          .from(tasks)
          .where(eq(tasks.id, args.taskId))
          .limit(1);

        if (!current) throw new Error("Task not found");
        if (current.boardId !== args.sourceBoardId) {
          throw new Error("Task does not belong to this board");
        }

        const fromColumnId = current.columnId;
        const [fromCol] = await tx
          .select({ columnKind: columns.columnKind })
          .from(columns)
          .where(eq(columns.id, fromColumnId))
          .limit(1);

        const completedAt = completedAtForTransition(
          fromCol?.columnKind,
          destKind,
          current.completedAt
        );

        await tx
          .update(tasks)
          .set({
            boardId: args.targetBoardId,
            columnId: destColumnId,
            completedAt,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, args.taskId));

        const src = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(eq(tasks.columnId, fromColumnId))
          .orderBy(asc(tasks.position));
        await applyPositions(
          tx,
          src.map((s) => s.id)
        );

        const dest = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.columnId, destColumnId), ne(tasks.id, args.taskId)))
          .orderBy(asc(tasks.position));
        await applyPositions(tx, [...dest.map((d) => d.id), args.taskId]);
      });

      return { ok: true, boardId: args.targetBoardId, columnId: destColumnId };
    } catch (e) {
      lastError = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "Task not found") {
        return { ok: false, status: 404, error: "Not found" };
      }
      if (!isRetryableDbError(e) || attempt === maxAttempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }

  throw lastError;
}
