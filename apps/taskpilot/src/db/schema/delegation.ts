import { pgTable, uuid, timestamp, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const taskDelegationHistory = pgTable(
  "task_delegation_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    fromAssigneeUserId: uuid("from_assignee_user_id"),
    toAssigneeUserId: uuid("to_assignee_user_id"),
    delegatedByUserId: uuid("delegated_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_delegation_history_task").on(t.taskId),
    index("idx_task_delegation_history_task_created").on(t.taskId, t.createdAt),
  ]
);
