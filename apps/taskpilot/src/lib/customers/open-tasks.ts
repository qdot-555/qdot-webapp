import { and, desc, eq, isNull } from "drizzle-orm";
import { boards, columns, taskCustomers, tasks } from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";

export type OpenCustomerTask = {
  id: string;
  title: string;
  boardId: string;
  boardName: string;
  columnName: string;
};

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

export async function listOpenCustomerTasks(
  db: DbExecutor,
  args: { customerId: string; workspaceId: string; limit?: number }
): Promise<{ tasks: OpenCustomerTask[]; truncated: boolean }> {
  const limit = Math.min(Math.max(1, args.limit ?? DEFAULT_LIMIT), MAX_LIMIT);
  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      boardId: tasks.boardId,
      boardName: boards.name,
      columnName: columns.name,
    })
    .from(taskCustomers)
    .innerJoin(tasks, eq(tasks.id, taskCustomers.taskId))
    .innerJoin(boards, eq(boards.id, tasks.boardId))
    .innerJoin(columns, eq(columns.id, tasks.columnId))
    .where(
      and(
        eq(taskCustomers.customerId, args.customerId),
        eq(boards.workspaceId, args.workspaceId),
        isNull(tasks.completedAt)
      )
    )
    .orderBy(boards.name, desc(tasks.updatedAt))
    .limit(limit + 1);

  const truncated = rows.length > limit;
  const tasksList = (truncated ? rows.slice(0, limit) : rows).map((row) => ({
    id: row.id,
    title: row.title,
    boardId: row.boardId,
    boardName: row.boardName,
    columnName: row.columnName,
  }));

  return { tasks: tasksList, truncated };
}
