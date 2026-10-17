import { pgTable, uuid, timestamp, index, uniqueIndex, text, integer } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tasks } from "./boards";

export const taskConversationMessages = pgTable(
  "task_conversation_messages",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").notNull(),
    body: text("body").notNull().default(""),
    targetAudience: text("target_audience").default("all"),
    targetUserId: uuid("target_user_id"),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_task_conversation_messages_task_created").on(t.taskId, t.createdAt, t.id),
    index("idx_task_conversation_messages_target").on(t.taskId, t.targetAudience, t.targetUserId),
    uniqueIndex("uq_task_conversation_idempotency").on(
      t.taskId,
      t.authorUserId,
      t.idempotencyKey
    ),
  ]
);

export const taskConversationMessageHistory = pgTable(
  "task_conversation_message_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    messageId: uuid("message_id"),
    editedByUserId: uuid("edited_by_user_id").notNull(),
    action: text("action").notNull(),
    previousBody: text("previous_body"),
    nextBody: text("next_body"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_conversation_history_task").on(t.taskId),
    index("idx_task_conversation_history_task_created").on(t.taskId, t.createdAt),
    index("idx_task_conversation_history_message").on(t.messageId),
  ]
);

export const taskConversationAttachment = pgTable(
  "task_conversation_attachment",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    messageId: uuid("message_id")
      .notNull()
      .references(() => taskConversationMessages.id, { onDelete: "cascade" }),
    storagePath: text("storage_path"),
    storageProvider: text("storage_provider").notNull().default("supabase"),
    storageConnectionId: uuid("storage_connection_id"),
    externalFileId: text("external_file_id"),
    externalUrl: text("external_url"),
    checksum: text("checksum"),
    fileName: text("file_name").notNull(),
    contentType: text("content_type"),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedByUserId: uuid("uploaded_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_conversation_attachment_message").on(t.messageId),
    index("idx_task_conversation_attachment_provider").on(t.storageProvider, t.storageConnectionId),
  ]
);
