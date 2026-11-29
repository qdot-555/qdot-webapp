import { randomUUID } from "crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { ownerScopedAssigneeCondition } from "@/lib/tasks/assignees";
import {
  boards,
  columns,
  columnTransitions,
  labels,
  tasks,
  taskLabels,
  taskCustomers,
  taskAssignees,
} from "@/db/schema";
import {
  copyTaskAssignees,
  copyTaskCustomers,
  copyTaskLabels,
  insertClonedTasks,
  type TaskRow,
} from "./helpers";
import type { DbExecutor } from "./db-executor";

export async function cloneBoard(
  tx: DbExecutor,
  args: {
    sourceBoardId: string;
    workspaceId: string;
    orgId: string | null;
    name: string;
    includeTasks: boolean;
  }
): Promise<{ newBoardId: string }> {
  const { sourceBoardId, workspaceId, orgId, name, includeTasks } = args;

  const [sourceBoard] = await tx
    .select({
      taskAddMode: boards.taskAddMode,
    })
    .from(boards)
    .where(eq(boards.id, sourceBoardId))
    .limit(1);
  if (!sourceBoard) throw new Error("cloneBoard: source board not found");

  const newBoardId = randomUUID();
  await tx.insert(boards).values({
    id: newBoardId,
    workspaceId,
    orgId,
    name,
    taskAddMode: sourceBoard.taskAddMode,
  });

  const [sourceCols, sourceTransitions, sourceLabels] = await Promise.all([
    tx
      .select()
      .from(columns)
      .where(eq(columns.boardId, sourceBoardId))
      .orderBy(asc(columns.position)),
    tx
      .select()
      .from(columnTransitions)
      .where(eq(columnTransitions.boardId, sourceBoardId)),
    tx
      .select()
      .from(labels)
      .where(eq(labels.boardId, sourceBoardId))
      .orderBy(asc(labels.position)),
  ]);

  const columnMap = new Map<string, string>();
  const columnKindByNewColumnId = new Map<string, string>();
  const newColRows = sourceCols.map((c) => {
    const newId = randomUUID();
    columnMap.set(c.id, newId);
    columnKindByNewColumnId.set(newId, c.columnKind);
    return {
      id: newId,
      boardId: newBoardId,
      name: c.name,
      columnKind: c.columnKind,
      position: c.position,
      quickAddEnabled: c.quickAddEnabled,
    };
  });
  if (newColRows.length > 0) {
    await tx.insert(columns).values(newColRows);
  }

  const newTransitionRows: Array<{
    boardId: string;
    fromColumnId: string;
    toColumnId: string;
  }> = [];
  for (const t of sourceTransitions) {
    const fromId = columnMap.get(t.fromColumnId);
    const toId = columnMap.get(t.toColumnId);
    if (!fromId || !toId || fromId === toId) continue;
    newTransitionRows.push({
      boardId: newBoardId,
      fromColumnId: fromId,
      toColumnId: toId,
    });
  }
  if (newTransitionRows.length > 0) {
    await tx.insert(columnTransitions).values(newTransitionRows);
  }

  const labelMap = new Map<string, string>();
  const newLabelRows = sourceLabels.map((L) => {
    const newLabelId = randomUUID();
    labelMap.set(L.id, newLabelId);
    return {
      id: newLabelId,
      boardId: newBoardId,
      name: L.name,
      color: L.color,
      position: L.position,
    };
  });
  if (newLabelRows.length > 0) {
    await tx.insert(labels).values(newLabelRows);
  }

  if (includeTasks) {
    const sourceTasks = await tx
      .select()
      .from(tasks)
      .where(eq(tasks.boardId, sourceBoardId))
      .orderBy(asc(tasks.columnId), asc(tasks.position));

    const taskMap = await insertClonedTasks(tx, {
      sourceTasks: sourceTasks as TaskRow[],
      boardId: newBoardId,
      orgId,
      workspaceId,
      columnMap,
      labelMap,
      columnKindByNewColumnId,
    });

    const oldTaskIds = sourceTasks.map((t) => t.id);
    if (oldTaskIds.length > 0) {
      const [labelLinks, customerLinks, assigneeLinks] = await Promise.all([
        tx
          .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
          .from(taskLabels)
          .where(inArray(taskLabels.taskId, oldTaskIds)),
        tx
          .select({ taskId: taskCustomers.taskId, customerId: taskCustomers.customerId })
          .from(taskCustomers)
          .where(inArray(taskCustomers.taskId, oldTaskIds)),
        tx
          .select({ taskId: taskAssignees.taskId, userId: taskAssignees.userId })
          .from(taskAssignees)
          // Only the owner org's own assignees: a delegate org's people belong to its delegation.
          .where(and(inArray(taskAssignees.taskId, oldTaskIds), ownerScopedAssigneeCondition())),
      ]);

      await copyTaskLabels(tx, {
        oldTaskIds,
        taskMap,
        labelMap,
        links: labelLinks.map((r) => ({ taskId: r.taskId, labelId: r.labelId })),
      });

      await copyTaskCustomers(tx, {
        taskMap,
        links: customerLinks.map((r) => ({ taskId: r.taskId, customerId: r.customerId })),
      });

      await copyTaskAssignees(tx, {
        taskMap,
        links: assigneeLinks.map((r) => ({ taskId: r.taskId, userId: r.userId })),
      });
    }
  }

  return { newBoardId };
}
