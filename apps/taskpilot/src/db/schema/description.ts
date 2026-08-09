import { pgTable, uuid, timestamp, index, text, integer } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tasks } from "./boards";

export const taskDescriptionHistory = pgTable(
  "task_description_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    editedByUserId: uuid("edited_by_user_id").notNull(),
    previousText: text("previous_text"),
    nextText: text("next_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_description_history_task").on(t.taskId),
    index("idx_task_description_history_task_created").on(t.taskId, t.createdAt),
  ]
);

export const taskDescriptionAttachment = pgTable(
  "task_description_attachment",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    descriptionHistoryId: uuid("description_history_id")
      .notNull()
      .references(() => taskDescriptionHistory.id, { onDelete: "cascade" }),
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
    index("idx_task_description_attachment_history").on(t.descriptionHistoryId),
    index("idx_task_description_attachment_provider").on(t.storageProvider, t.storageConnectionId),
  ]
);
