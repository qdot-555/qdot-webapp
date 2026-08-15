import {
  pgTable,
  uuid,
  timestamp,
  text,
  boolean,
  bigint,
  integer,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizations } from "./organizations";
import { customers } from "./customers";

export const fileExplorerEntries = pgTable(
  "file_explorer_entries",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    fyKey: text("fy_key").notNull(),
    fyLabel: text("fy_label").notNull(),
    attachmentKind: text("attachment_kind").notNull(), // description | delegation | conversation
    attachmentId: uuid("attachment_id").notNull(),
    taskId: uuid("task_id").notNull(),
    boardId: uuid("board_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
    storageProvider: text("storage_provider").notNull().default("supabase"),
    externalUrl: text("external_url"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull(),
    uploadedByUserId: uuid("uploaded_by_user_id"),
    isCanonical: boolean("is_canonical").notNull().default(false),
    driveShortcutFileId: text("drive_shortcut_file_id"),
    driveParentFolderId: text("drive_parent_folder_id"),
    availability: text("availability").notNull().default("available"), // available | missing_external | provider_error
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_file_explorer_entries_org_customer_att").on(
      t.orgId,
      t.customerId,
      t.attachmentKind,
      t.attachmentId
    ),
    index("idx_file_explorer_entries_org_customer_fy").on(
      t.orgId,
      t.customerId,
      t.fyKey,
      t.uploadedAt
    ),
    index("idx_file_explorer_entries_org_workspace_customer").on(
      t.orgId,
      t.workspaceId,
      t.customerId
    ),
    index("idx_file_explorer_entries_org_task").on(t.orgId, t.taskId),
    index("idx_file_explorer_entries_org_file_name").on(t.orgId, t.fileName),
  ]
);

export const fileExplorerSyncOutbox = pgTable(
  "file_explorer_sync_outbox",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    op: text("op").notNull(),
    payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
    status: text("status").notNull().default("pending"), // pending | processing | succeeded | failed | dead
    attempts: integer("attempts").notNull().default(0),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_file_explorer_outbox_claim").on(t.status, t.nextRunAt),
    index("idx_file_explorer_outbox_org").on(t.orgId),
  ]
);

export const fileExplorerBackfillCheckpoint = pgTable("file_explorer_backfill_checkpoint", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  phase: text("phase").notNull().default("index"), // index | drive_remap | done
  cursorKind: text("cursor_kind"),
  cursorId: uuid("cursor_id"),
  stats: jsonb("stats").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
