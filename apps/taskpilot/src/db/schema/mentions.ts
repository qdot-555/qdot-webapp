import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tasks } from "./boards";

/**
 * Indexed record of @mentions found in task descriptions and conversation messages.
 * The canonical mention text lives inline in tasks.description / message body
 * as tokens (see src/lib/mentions/token.ts); this table powers notifications,
 * dedup, and "where am I mentioned" style lookups.
 */
export const mentions = pgTable(
  "mentions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    /** "task_description" | "conversation_message" */
    sourceType: text("source_type").notNull(),
    /** taskId for descriptions, messageId for conversation messages */
    sourceId: uuid("source_id").notNull(),
    /** "member" | "customer" */
    mentionedType: text("mentioned_type").notNull(),
    /** set when mentionedType = "member" */
    mentionedUserId: uuid("mentioned_user_id"),
    /** set when mentionedType = "customer" */
    mentionedCustomerId: uuid("mentioned_customer_id"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_mentions_task").on(t.taskId),
    index("idx_mentions_source").on(t.sourceType, t.sourceId),
    index("idx_mentions_user").on(t.mentionedUserId),
    index("idx_mentions_customer").on(t.mentionedCustomerId),
  ]
);
