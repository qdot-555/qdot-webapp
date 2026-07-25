import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { comments, taskLabels, tasks } from "@/db/schema";
import type { DbExecutor } from "./db-executor";
import { copyTaskCustomers } from "@/lib/tasks/customers";

export type TaskRow = InferSelectModel<typeof tasks>;
export type TaskInsert = InferInsertModel<typeof tasks>;

/** Map old column id -> new column id (same for board clone; column clone uses one entry). */
export function remapTaskToColumn(
  source: TaskRow,
  columnMap: Map<string, string>
): string {
  const next = columnMap.get(source.columnId);
  if (!next) throw new Error(`clone: missing column mapping for ${source.columnId}`);
  return next;
}

/**
 * Insert tasks in two passes: non-instances first, then instances with remapped recurrenceTemplateId.
 * When template id is missing in taskMap (column clone with instance pointing outside cloned set), strips recurrence.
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
    /** When null, label ids are unchanged (column/task clone on same board). */
  }
): Promise<Map<string, string>> {
  const { sourceTasks, boardId, orgId, workspaceId, columnMap, labelMap } = args;
  const taskMap = new Map<string, string>();

  // Templates and normal tasks: no template pointer. Instances: recurrenceTemplateId set (truthy UUID).
  const pass1 = sourceTasks.filter((t) => !t.recurrenceTemplateId);
  const pass2 = sourceTasks.filter((t) => Boolean(t.recurrenceTemplateId));

  const buildBase = (t: TaskRow): Omit<TaskInsert, "id"> => ({
    boardId,
    orgId,
    workspaceId,
    columnId: remapTaskToColumn(t, columnMap),
    title: t.title,
    description: t.description,
    priority: t.priority,
    assigneeUserId: t.assigneeUserId,
    dueDate: t.dueDate,
    position: t.position,
    recurrenceType: t.recurrenceType,
    recurrenceConfig: t.recurrenceConfig,
    recurrenceTemplateId: null,
    recurrenceLastGeneratedAt: t.recurrenceLastGeneratedAt,
  });

  for (const t of pass1) {
    const [row] = await tx
      .insert(tasks)
      .values({
        ...buildBase(t),
        recurrenceTemplateId: null,
      })
      .returning({ id: tasks.id });
    taskMap.set(t.id, row.id);
  }

  for (const t of pass2) {
    const mappedTemplate = t.recurrenceTemplateId
      ? taskMap.get(t.recurrenceTemplateId)
      : undefined;
    const stripRecurrence = mappedTemplate == null;
    const [row] = await tx
      .insert(tasks)
      .values({
        ...buildBase(t),
        recurrenceType: stripRecurrence ? null : t.recurrenceType,
        recurrenceConfig: stripRecurrence ? null : t.recurrenceConfig,
        recurrenceTemplateId: stripRecurrence ? null : mappedTemplate,
        recurrenceLastGeneratedAt: stripRecurrence ? null : t.recurrenceLastGeneratedAt,
      })
      .returning({ id: tasks.id });
    taskMap.set(t.id, row.id);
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
  for (const link of links) {
    const newTaskId = taskMap.get(link.taskId);
    if (!newTaskId) continue;
    const newLabelId = labelMap ? labelMap.get(link.labelId) ?? null : link.labelId;
    if (labelMap && newLabelId == null) continue;
    await tx.insert(taskLabels).values({
      taskId: newTaskId,
      labelId: newLabelId as string,
    });
  }
}

export { copyTaskCustomers };

export async function copyComments(
  tx: DbExecutor,
  args: {
    rows: { taskId: string; authorUserId: string; body: string }[];
    taskMap: Map<string, string>;
  }
): Promise<void> {
  const { rows, taskMap } = args;
  for (const c of rows) {
    const newTaskId = taskMap.get(c.taskId);
    if (!newTaskId) continue;
    await tx.insert(comments).values({
      taskId: newTaskId,
      authorUserId: c.authorUserId,
      body: c.body,
    });
  }
}
