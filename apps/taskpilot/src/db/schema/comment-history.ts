import { pgTable, uuid, timestamp, index, text } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tasks } from "./boards";

export const taskCommentHistory = pgTable(
  "task_comment_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id"),
    editedByUserId: uuid("edited_by_user_id").notNull(),
    action: text("action").notNull(),
    previousBody: text("previous_body"),
    nextBody: text("next_body"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_comment_history_task").on(t.taskId),
    index("idx_task_comment_history_task_created").on(t.taskId, t.createdAt),
    index("idx_task_comment_history_comment").on(t.commentId),
  ]
);
