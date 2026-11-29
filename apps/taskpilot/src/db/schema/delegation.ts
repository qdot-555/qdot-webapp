import { pgTable, uuid, timestamp, index, uniqueIndex, text, integer, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { profiles } from "./profiles";
import { organizations } from "./organizations";
import { tasks } from "./boards";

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
    /** The email the request was sent to, shown to the sending organization (migration 0084). */
    invitedEmail: text("invited_email"),
  },
  (t) => [
    uniqueIndex("uq_org_delegation_links_pair").on(t.sourceOrgId, t.targetOrgId),
    index("idx_org_delegation_links_source").on(t.sourceOrgId),
    index("idx_org_delegation_links_target").on(t.targetOrgId),
    index("idx_org_delegation_links_status").on(t.status),
  ]
);

export const contractorRoster = pgTable(
  "contractor_roster",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    contractorUserId: uuid("contractor_user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    collaboratorUserId: uuid("collaborator_user_id")
      .references(() => profiles.userId, { onDelete: "set null" }),
    email: text("email").notNull(),
    displayName: text("display_name"),
    phoneNumber: text("phone_number"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_contractor_roster_user_email").on(t.contractorUserId, t.email),
    index("idx_contractor_roster_contractor").on(t.contractorUserId),
    index("idx_contractor_roster_collaborator").on(t.collaboratorUserId),
  ]
);

/**
 * Task-specific organization-to-organization delegation tree edge.
 * Represents a single original task delegated across organizations at arbitrary depth.
 */
export const taskDelegations = pgTable(
  "task_delegations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    parentDelegationId: uuid("parent_delegation_id"),
    delegatedByOrgId: uuid("delegated_by_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    delegatedToOrgId: uuid("delegated_to_org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    delegatedByUserId: uuid("delegated_by_user_id")
      .notNull()
      .references(() => profiles.userId, { onDelete: "cascade" }),
    status: text("status")
      .notNull()
      .default("active"), // 'on_hold' | 'pending' | 'active' | 'declined' | 'revoked' (stopped / withdrawn)
    notes: text("notes"),
    /** Shown to the partner while the collaboration is on hold. */
    waitingNote: text("waiting_note"),
    /** Why a collaboration was stopped, withdrawn or declined; required for collaborations. */
    endedReason: text("ended_reason"),
    endedByOrgId: uuid("ended_by_org_id"),
    endedByUserId: uuid("ended_by_user_id"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** A collaboration started to continue a stopped one. */
    continuesFromId: uuid("continues_from_id"),
    /** Org names at creation, so the record stays readable after an organization is gone. */
    fromOrgName: text("from_org_name"),
    toOrgName: text("to_org_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_task_delegations_task").on(t.taskId),
    index("idx_task_delegations_parent").on(t.parentDelegationId),
    index("idx_task_delegations_by_org").on(t.delegatedByOrgId),
    index("idx_task_delegations_to_org").on(t.delegatedToOrgId),
    index("idx_task_delegations_status").on(t.status),
    index("idx_task_delegations_created_at").on(t.createdAt),
    uniqueIndex("uq_active_task_delegation_org")
      .on(t.taskId, t.delegatedToOrgId)
      .where(sql`${t.status} IN ('on_hold', 'pending', 'active')`),
  ]
);

/**
 * Append-only history of every delegation / collaboration, written by a trigger on
 * task_delegations (migration 0077) so no code path can skip it. No foreign key to
 * task_delegations: the record outlives the edge.
 */
export const taskDelegationEvents = pgTable(
  "task_delegation_events",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    delegationId: uuid("delegation_id").notNull(),
    taskId: uuid("task_id").notNull(),
    /** 'created' | 'status_changed' | 'waiting_note_changed' | 'handed_over' | 'continued' */
    event: text("event").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    actorUserId: uuid("actor_user_id"),
    actorOrgId: uuid("actor_org_id"),
    reason: text("reason"),
    details: jsonb("details"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_delegation_events_delegation").on(t.delegationId, t.createdAt),
    index("idx_task_delegation_events_task").on(t.taskId),
  ]
);


/**
 * An update to a task's shared fields waiting for its organization to pass it on (migration
 * 0079): highlighted on the task until that organization shares it with chosen direct
 * collaborators or dismisses it. One open row per task and organization.
 */
export const collaborationUpdates = pgTable(
  "collaboration_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    orgId: uuid("org_id").notNull(),
    /** The direct neighbour the update came from; null for the organization's own edit. */
    fromOrgId: uuid("from_org_id"),
    fromOrgName: text("from_org_name"),
    /** 'title' | 'description' | 'dueDate' | 'priority' | 'files' */
    fields: text("fields").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolution: text("resolution"),
    resolvedByUserId: uuid("resolved_by_user_id"),
  },
  (t) => [uniqueIndex("uq_collaboration_updates_open").on(t.taskId, t.orgId).where(sql`${t.resolvedAt} IS NULL`)]
);
