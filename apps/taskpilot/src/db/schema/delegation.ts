import { pgTable, uuid, timestamp, index, uniqueIndex, text, integer, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const taskDelegationHistory = pgTable(
  "task_delegation_history",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    /** Assignees before the change (empty = was unassigned). */
    fromAssigneeUserIds: uuid("from_assignee_user_ids").array().notNull().default([]),
    /** Assignees after the change (empty = cleared). */
    toAssigneeUserIds: uuid("to_assignee_user_ids").array().notNull().default([]),
    delegatedByUserId: uuid("delegated_by_user_id").notNull(),
    reason: text("reason"),
    relatedChanges: jsonb("related_changes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_delegation_history_task").on(t.taskId),
    index("idx_task_delegation_history_task_created").on(t.taskId, t.createdAt),
  ]
);

export const taskDelegationAttachment = pgTable(
  "task_delegation_attachment",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    delegationHistoryId: uuid("delegation_history_id")
      .notNull()
      .references(() => taskDelegationHistory.id, { onDelete: "cascade" }),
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
    index("idx_task_delegation_attachment_history").on(t.delegationHistoryId),
    index("idx_task_delegation_attachment_provider").on(t.storageProvider, t.storageConnectionId),
  ]
);

export const taskEscalations = pgTable(
  "task_escalations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    orgId: uuid("org_id"),
    escalatedByUserId: uuid("escalated_by_user_id").notNull(),
    recipientUserId: uuid("recipient_user_id").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    urgencyLevel: text("urgency_level").notNull().default("urgent"),
    message: text("message"),
    status: text("status").notNull().default("sent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_escalations_task").on(t.taskId),
    index("idx_task_escalations_task_created").on(t.taskId, t.createdAt),
    index("idx_task_escalations_escalated_by").on(t.escalatedByUserId),
    index("idx_task_escalations_recipient").on(t.recipientUserId),
  ]
);

export const orgDelegationLinks = pgTable(
  "org_delegation_links",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    sourceOrgId: uuid("source_org_id").notNull(),
    targetOrgId: uuid("target_org_id").notNull(),
    status: text("status").notNull().default("pending"), // pending | approved | revoked
    requestedByUserId: uuid("requested_by_user_id"),
    approvedByUserId: uuid("approved_by_user_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_org_delegation_links_pair").on(t.sourceOrgId, t.targetOrgId),
    index("idx_org_delegation_links_source").on(t.sourceOrgId),
    index("idx_org_delegation_links_target").on(t.targetOrgId),
    index("idx_org_delegation_links_status").on(t.status),
  ]
);
