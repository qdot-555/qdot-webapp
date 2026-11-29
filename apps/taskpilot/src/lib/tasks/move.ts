import { db } from "@/data/store";
import { columns, tasks } from "@/db/schema";
import { completedAtForTransition } from "@/lib/tasks/completion";
import { lockBoardIdsInOrder } from "@/lib/tasks/relocate-policy";
import { isTransitionAllowed } from "@/lib/workflow";
import { lockTaskDelegations } from "@/lib/tasks/delegation-service";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function isRetryableDbError(e: unknown): boolean {
  const cause =
    e instanceof Error && e.cause instanceof Error
      ? e.cause.message
      : e instanceof Error && e.cause != null
        ? String(e.cause)
        : "";
  const full = `${e instanceof Error ? e.message : String(e)} ${cause}`.toLowerCase();
  return (
    full.includes("deadlock") ||
    full.includes("could not serialize") ||
    full.includes("40001") ||
    full.includes("40p01")
  );
}

/** Include nested postgres cause — Drizzle's message alone hides deadlock/timeout detail. */
export function formatDbError(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause =
    e.cause instanceof Error ? e.cause.message : e.cause != null ? String(e.cause) : null;
  return cause ? `${e.message} (${cause})` : e.message;
}

export async function applyPositions(tx: Tx, orderedIds: string[]) {
  if (orderedIds.length === 0) return;
  const values = sql.join(
    orderedIds.map((id, i) => sql`(${id}::uuid, ${i})`),
    sql`, `
  );
  await tx.execute(sql`
    UPDATE tasks AS t
    SET position = v.pos::int
    FROM (VALUES ${values}) AS v(id, pos)
    WHERE t.id = v.id
  `);
}

/** A status change that is not valid for the task's board as it is now (under the board lock). */
export class TaskStatusChangeError extends Error {}

/** The caller's access to the task changed or ended while the move was in flight. */
export class TaskAccessChangedError extends Error {
  constructor() {
    super("Your access to this task changed; reload it and try again");
  }
}

/**
 * Under the board lock: the target must be a column of this board, and the move from the
 * task's current column (re-read under the lock) must be allowed by the board's workflow.
 */
export async function assertStatusChangeAllowed(
  tx: Tx,
  boardId: string,
  fromColumnId: string,
  toColumnId: string
): Promise<void> {
  const [target] = await tx
    .select({ boardId: columns.boardId })
    .from(columns)
    .where(eq(columns.id, toColumnId))
    .limit(1);
  if (!target || target.boardId !== boardId) {
    throw new TaskStatusChangeError("Column does not belong to this board");
  }
  if (fromColumnId !== toColumnId && !(await isTransitionAllowed(boardId, fromColumnId, toColumnId))) {
    throw new TaskStatusChangeError("Workflow does not allow moving tasks from this column to the target column");
  }
}

export async function lockBoard(tx: Tx, boardId: string) {
  // Serialize position updates per board to avoid deadlocks from concurrent reindexes.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${boardId}::text))`);
}

export async function lockBoardsInOrder(tx: Tx, boardIdA: string, boardIdB: string) {
  const [first, second] = lockBoardIdsInOrder(boardIdA, boardIdB);
  await lockBoard(tx, first);
  if (second !== first) await lockBoard(tx, second);
}

/**
 * Move a task to a column index and compact positions.
 * Safe under concurrent rapid moves (advisory lock + deadlock retry).
 */
export async function moveTaskToColumn(params: {
  boardId: string;
  taskId: string;
  toColumnId: string;
  newIndex: number;
  /**
   * Re-checked under the task's delegation lock (after the board lock), so a move cannot commit
   * after a revocation of the caller's delegation has committed. Omit for tasks without an org.
   */
  authorize?: (tx: Tx) => Promise<boolean>;
}): Promise<void> {
  const { boardId, taskId, toColumnId, newIndex, authorize } = params;
  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await db.transaction(async (tx) => {
        await lockBoard(tx, boardId);
        if (authorize) {
          await lockTaskDelegations(tx as never, taskId);
          if (!(await authorize(tx))) throw new TaskAccessChangedError();
        }

        const [current] = await tx
          .select({
            columnId: tasks.columnId,
            boardId: tasks.boardId,
            completedAt: tasks.completedAt,
          })
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);

        if (!current) {
          throw new Error("Task not found");
        }
        if (current.boardId !== boardId) {
          throw new Error("Task does not belong to this board");
        }

        const fromColumnId = current.columnId;
        await assertStatusChangeAllowed(tx, boardId, fromColumnId, toColumnId);

        if (fromColumnId === toColumnId) {
          const siblings = await tx
            .select({ id: tasks.id })
            .from(tasks)
            .where(eq(tasks.columnId, fromColumnId))
            .orderBy(asc(tasks.position));

          const ids = siblings.map((s) => s.id).filter((id) => id !== taskId);
          const insertAt = Math.min(Math.max(newIndex, 0), ids.length);
          ids.splice(insertAt, 0, taskId);
          await applyPositions(tx, ids);
          return;
        }

        const kindRows = await tx
          .select({ id: columns.id, columnKind: columns.columnKind })
          .from(columns)
          .where(inArray(columns.id, [fromColumnId, toColumnId]));
        const kindById = new Map(kindRows.map((r) => [r.id, r.columnKind]));
        const completedAt = completedAtForTransition(
          kindById.get(fromColumnId),
          kindById.get(toColumnId),
          current.completedAt
        );

        await tx
          .update(tasks)
          .set({ columnId: toColumnId, completedAt, updatedAt: new Date() })
          .where(eq(tasks.id, taskId));

        // Fetch both source & destination column tasks in a single query under the board lock.
        const affected = await tx
          .select({ id: tasks.id, columnId: tasks.columnId })
          .from(tasks)
          .where(inArray(tasks.columnId, [fromColumnId, toColumnId]))
          .orderBy(asc(tasks.position));

        const srcIds: string[] = [];
        const destIds: string[] = [];
        for (const row of affected) {
          if (row.columnId === fromColumnId) srcIds.push(row.id);
          else if (row.columnId === toColumnId && row.id !== taskId) destIds.push(row.id);
        }

        const insertAt = Math.min(Math.max(newIndex, 0), destIds.length);
        destIds.splice(insertAt, 0, taskId);

        const posUpdates = [
          ...srcIds.map((id, pos) => ({ id, pos })),
          ...destIds.map((id, pos) => ({ id, pos })),
        ];
        if (posUpdates.length > 0) {
          const values = sql.join(
            posUpdates.map(({ id, pos }) => sql`(${id}::uuid, ${pos})`),
            sql`, `
          );
          await tx.execute(sql`
            UPDATE tasks AS t
            SET position = v.pos::int
            FROM (VALUES ${values}) AS v(id, pos)
            WHERE t.id = v.id
          `);
        }
      });
      return;
    } catch (e) {
      lastError = e;
      if (!isRetryableDbError(e) || attempt === maxAttempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }

  throw lastError;
}

/**
 * After a column change (e.g. PATCH), place the task at the end of the target
 * column and compact the source column. Call only when columns differ.
 */
export async function reindexAfterColumnChange(params: {
  boardId: string;
  taskId: string;
  fromColumnId: string;
  toColumnId: string;
}): Promise<void> {
  const { boardId, taskId, fromColumnId, toColumnId } = params;
  if (fromColumnId === toColumnId) return;

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await db.transaction(async (tx) => {
        await lockBoard(tx, boardId);

        const affected = await tx
          .select({ id: tasks.id, columnId: tasks.columnId })
          .from(tasks)
          .where(inArray(tasks.columnId, [fromColumnId, toColumnId]))
          .orderBy(asc(tasks.position));

        const srcIds: string[] = [];
        const destIds: string[] = [];
        for (const row of affected) {
          if (row.columnId === fromColumnId) srcIds.push(row.id);
          else if (row.columnId === toColumnId && row.id !== taskId) destIds.push(row.id);
        }
        destIds.push(taskId);

        const posUpdates = [
          ...srcIds.map((id, pos) => ({ id, pos })),
          ...destIds.map((id, pos) => ({ id, pos })),
        ];
        if (posUpdates.length > 0) {
          const values = sql.join(
            posUpdates.map(({ id, pos }) => sql`(${id}::uuid, ${pos})`),
            sql`, `
          );
          await tx.execute(sql`
            UPDATE tasks AS t
            SET position = v.pos::int
            FROM (VALUES ${values}) AS v(id, pos)
            WHERE t.id = v.id
          `);
        }
      });
      return;
    } catch (e) {
      lastError = e;
      if (!isRetryableDbError(e) || attempt === maxAttempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }

  throw lastError;
}
