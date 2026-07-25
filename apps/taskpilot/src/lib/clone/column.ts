import { randomUUID } from "crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  columns,
  columnTransitions,
  tasks,
  taskLabels,
  taskCustomers,
  comments,
} from "@/db/schema";
import { copyComments, copyTaskCustomers, copyTaskLabels, insertClonedTasks, type TaskRow } from "./helpers";
import type { DbExecutor } from "./db-executor";

/**
 * Duplicate a column at max(position)+1 on the same board.
 * Adds parallel workflow edges: each transition involving the source column is also added with the new column id in place of the source.
 */
export async function cloneColumn(
  tx: DbExecutor,
  args: {
    boardId: string;
    sourceColumnId: string;
    name: string;
    includeTasks: boolean;
  }
): Promise<{ newColumnId: string }> {
  const { boardId, sourceColumnId, name, includeTasks } = args;

  const [sourceCol] = await tx
    .select()
    .from(columns)
    .where(and(eq(columns.id, sourceColumnId), eq(columns.boardId, boardId)))
    .limit(1);
  if (!sourceCol) throw new Error("cloneColumn: column not found");

  // Snapshot tasks before any inserts so we always clone the correct rows (same TX, no visibility quirks).
  const columnTasksSnapshot =
    includeTasks
      ? await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, sourceColumnId)))
          .orderBy(asc(tasks.position))
      : [];

  const posRows = await tx
    .select({ position: columns.position })
    .from(columns)
    .where(eq(columns.boardId, boardId));
  const nextPosition =
    posRows.length === 0 ? 0 : Math.max(...posRows.map((r) => r.position)) + 1;
  const newColumnId = randomUUID();

  await tx.insert(columns).values({
    id: newColumnId,
    boardId,
    name,
    position: nextPosition,
    quickAddEnabled: sourceCol.quickAddEnabled,
  });

  const transitions = await tx
    .select()
    .from(columnTransitions)
    .where(eq(columnTransitions.boardId, boardId));

  const seen = new Set<string>();
  for (const t of transitions) {
    if (t.fromColumnId !== sourceColumnId && t.toColumnId !== sourceColumnId) continue;
    const fromId = t.fromColumnId === sourceColumnId ? newColumnId : t.fromColumnId;
    const toId = t.toColumnId === sourceColumnId ? newColumnId : t.toColumnId;
    if (fromId === toId) continue;
    const key = `${fromId}:${toId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await tx
      .insert(columnTransitions)
      .values({
        boardId,
        fromColumnId: fromId,
        toColumnId: toId,
      })
      .onConflictDoNothing({
        target: [columnTransitions.boardId, columnTransitions.fromColumnId, columnTransitions.toColumnId],
      });
  }

  if (!includeTasks) {
    return { newColumnId };
  }

  if (columnTasksSnapshot.length === 0) {
    return { newColumnId };
  }

  const columnMap = new Map<string, string>([
    [sourceColumnId, newColumnId],
  ]);

  const taskMap = await insertClonedTasks(tx, {
    sourceTasks: columnTasksSnapshot as TaskRow[],
    boardId,
    orgId: columnTasksSnapshot[0]?.orgId ?? null,
    workspaceId: columnTasksSnapshot[0]?.workspaceId ?? null,
    columnMap,
    labelMap: null,
  });

  const oldTaskIds = columnTasksSnapshot.map((t) => t.id);

  const labelLinks = await tx
    .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
    .from(taskLabels)
    .where(inArray(taskLabels.taskId, oldTaskIds));

  await copyTaskLabels(tx, {
    oldTaskIds,
    taskMap,
    labelMap: null,
    links: labelLinks.map((r) => ({ taskId: r.taskId, labelId: r.labelId })),
  });

  const customerLinks = await tx
    .select({ taskId: taskCustomers.taskId, customerId: taskCustomers.customerId })
    .from(taskCustomers)
    .where(inArray(taskCustomers.taskId, oldTaskIds));

  await copyTaskCustomers(tx, {
    taskMap,
    links: customerLinks.map((r) => ({ taskId: r.taskId, customerId: r.customerId })),
  });

  const commentRows = await tx
    .select({
      taskId: comments.taskId,
      authorUserId: comments.authorUserId,
      body: comments.body,
    })
    .from(comments)
    .where(inArray(comments.taskId, oldTaskIds));

  await copyComments(tx, {
    rows: commentRows.map((r) => ({
      taskId: r.taskId,
      authorUserId: r.authorUserId,
      body: r.body,
    })),
    taskMap,
  });

  return { newColumnId };
}
