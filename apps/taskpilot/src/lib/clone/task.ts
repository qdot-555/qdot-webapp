import { and, count, eq } from "drizzle-orm";
import { boards, columns, tasks, taskLabels, taskCustomers, taskAssignees } from "@/db/schema";
import {
  completedAtForColumnKind,
  copyTaskAssignees,
  copyTaskCustomers,
  copyTaskLabels,
} from "./helpers";
import type { DbExecutor } from "./db-executor";

export async function cloneTask(
  tx: DbExecutor,
  args: {
    sourceTaskId: string;
    targetColumnId: string;
    title: string;
  }
): Promise<{ newTaskId: string }> {
  const { sourceTaskId, targetColumnId, title } = args;

  const [source] = await tx
    .select()
    .from(tasks)
    .where(eq(tasks.id, sourceTaskId))
    .limit(1);
  if (!source) throw new Error("cloneTask: task not found");

  const [boardRow] = await tx
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, source.boardId))
    .limit(1);
  if (!boardRow) throw new Error("cloneTask: board not found");

  const [col] = await tx
    .select({ id: columns.id, columnKind: columns.columnKind })
    .from(columns)
    .where(and(eq(columns.id, targetColumnId), eq(columns.boardId, source.boardId)))
    .limit(1);
  if (!col) throw new Error("cloneTask: target column not on same board");

  const [{ c }] = await tx
    .select({ c: count() })
    .from(tasks)
    .where(and(eq(tasks.boardId, source.boardId), eq(tasks.columnId, targetColumnId)));

  const isInstance = source.recurrenceTemplateId != null;
  const recurrenceType = isInstance ? null : source.recurrenceType;
  const recurrenceConfig = isInstance ? null : source.recurrenceConfig;
  const recurrenceLastGeneratedAt = isInstance ? null : source.recurrenceLastGeneratedAt;

  const [inserted] = await tx
    .insert(tasks)
    .values({
      boardId: source.boardId,
      orgId: source.orgId,
      workspaceId: source.workspaceId,
      columnId: targetColumnId,
      title,
      description: source.description,
      priority: source.priority,
      dueDate: source.dueDate,
      originalEstimateMinutes: source.originalEstimateMinutes,
      remainingEstimateMinutes: source.originalEstimateMinutes,
      completedAt: completedAtForColumnKind(col.columnKind),
      position: Number(c),
      recurrenceType,
      recurrenceConfig,
      recurrenceTemplateId: null,
      recurrenceLastGeneratedAt,
    })
    .returning({ id: tasks.id });

  const newTaskId = inserted.id;
  const taskMap = new Map<string, string>([[sourceTaskId, newTaskId]]);

  const labelLinks = await tx
    .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
    .from(taskLabels)
    .where(eq(taskLabels.taskId, sourceTaskId));

  await copyTaskLabels(tx, {
    oldTaskIds: [sourceTaskId],
    taskMap,
    labelMap: null,
    links: labelLinks.map((r) => ({ taskId: r.taskId, labelId: r.labelId })),
  });

  const customerLinks = await tx
    .select({ taskId: taskCustomers.taskId, customerId: taskCustomers.customerId })
    .from(taskCustomers)
    .where(eq(taskCustomers.taskId, sourceTaskId));

  await copyTaskCustomers(tx, {
    taskMap,
    links: customerLinks.map((r) => ({ taskId: r.taskId, customerId: r.customerId })),
  });

  const assigneeLinks = await tx
    .select({ taskId: taskAssignees.taskId, userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, sourceTaskId));

  await copyTaskAssignees(tx, {
    taskMap,
    links: assigneeLinks.map((r) => ({ taskId: r.taskId, userId: r.userId })),
  });

  return { newTaskId };
}
