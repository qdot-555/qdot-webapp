import { randomUUID } from "crypto";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { taskLabels, tasks } from "@/db/schema";
import type { DbExecutor } from "./db-executor";
import { copyTaskCustomers } from "@/lib/tasks/customers";
import { copyTaskAssignees } from "@/lib/tasks/assignees";

export type TaskRow = InferSelectModel<typeof tasks>;
export type TaskInsert = InferInsertModel<typeof tasks>;

/** Map old column id -> new column id (board clone remaps every task to its cloned column). */
export function remapTaskToColumn(
  source: TaskRow,
  columnMap: Map<string, string>
): string {
  const next = columnMap.get(source.columnId);
  if (!next) throw new Error(`clone: missing column mapping for ${source.columnId}`);
  return next;
}

/** Fresh completion state: a task is only "completed" if it lands in a done column. */
export function completedAtForColumnKind(columnKind: string | undefined): Date | null {
  return columnKind === "done" ? new Date() : null;
}

/**
 * Insert tasks in two passes: non-instances first, then instances with remapped recurrenceTemplateId.
 * When template id is missing in taskMap, strips recurrence.
 * Copies planning fields (estimates) but resets runtime state: remaining estimate is reset to the
 * original estimate (no worklogs are copied) and completedAt is derived from the destination column kind.
 */
export async function insertClonedTasks(
  tx: DbExecutor,
  args: {
    sourceTasks: TaskRow[];
    boardId: string;
    orgId: string | null;
    workspaceId: string | null;
    columnMap: Map<string, string>;
    labelMap: Map<string, string> | null;
    /** When null, label ids are unchanged. */
    columnKindByNewColumnId: Map<string, string>;
  }
): Promise<Map<string, string>> {
  const { sourceTasks, boardId, orgId, workspaceId, columnMap, labelMap, columnKindByNewColumnId } =
    args;
  const taskMap = new Map<string, string>();

  // Templates and normal tasks: no template pointer. Instances: recurrenceTemplateId set (truthy UUID).
  const pass1 = sourceTasks.filter((t) => !t.recurrenceTemplateId);
  const pass2 = sourceTasks.filter((t) => Boolean(t.recurrenceTemplateId));

  const buildBase = (t: TaskRow): Omit<TaskInsert, "id"> => {
    const newColumnId = remapTaskToColumn(t, columnMap);
    return {
      boardId,
      orgId,
      workspaceId,
      columnId: newColumnId,
      title: t.title,
      description: t.description,
      priority: t.priority,
      dueDate: t.dueDate,
      originalEstimateMinutes: t.originalEstimateMinutes,
      remainingEstimateMinutes: t.originalEstimateMinutes,
      completedAt: completedAtForColumnKind(columnKindByNewColumnId.get(newColumnId)),
      position: t.position,
      recurrenceType: t.recurrenceType,
      recurrenceConfig: t.recurrenceConfig,
      recurrenceTemplateId: null,
      recurrenceLastGeneratedAt: t.recurrenceLastGeneratedAt,
    };
  };

  if (pass1.length > 0) {
    const pass1Values = pass1.map((t) => {
      const id = randomUUID();
      taskMap.set(t.id, id);
      return {
        id,
        ...buildBase(t),
        recurrenceTemplateId: null,
      };
    });
    await tx.insert(tasks).values(pass1Values);
  }

  if (pass2.length > 0) {
    const pass2Values = pass2.map((t) => {
      const id = randomUUID();
      taskMap.set(t.id, id);
      const mappedTemplate = t.recurrenceTemplateId
        ? taskMap.get(t.recurrenceTemplateId)
        : undefined;
      const stripRecurrence = mappedTemplate == null;
      return {
        id,
        ...buildBase(t),
        recurrenceType: stripRecurrence ? null : t.recurrenceType,
        recurrenceConfig: stripRecurrence ? null : t.recurrenceConfig,
        recurrenceTemplateId: stripRecurrence ? null : mappedTemplate,
        recurrenceLastGeneratedAt: stripRecurrence ? null : t.recurrenceLastGeneratedAt,
      };
    });
    await tx.insert(tasks).values(pass2Values);
  }

  return taskMap;
}

export async function copyTaskLabels(
  tx: DbExecutor,
  args: {
    oldTaskIds: string[];
    taskMap: Map<string, string>;
    labelMap: Map<string, string> | null;
    /** Rows from source task_labels for tasks in oldTaskIds */
    links: { taskId: string; labelId: string }[];
  }
): Promise<void> {
  const { taskMap, labelMap, links } = args;
  const rows: Array<{ taskId: string; labelId: string }> = [];
  for (const link of links) {
    const newTaskId = taskMap.get(link.taskId);
    if (!newTaskId) continue;
    const newLabelId = labelMap ? labelMap.get(link.labelId) ?? null : link.labelId;
    if (labelMap && newLabelId == null) continue;
    rows.push({
      taskId: newTaskId,
      labelId: newLabelId as string,
    });
  }
  if (rows.length > 0) {
    await tx.insert(taskLabels).values(rows);
  }
}

export { copyTaskCustomers, copyTaskAssignees };
