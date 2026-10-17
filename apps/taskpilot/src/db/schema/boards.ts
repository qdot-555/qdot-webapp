import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { priorityEnum } from "./enums";

export const boards = pgTable(
  "boards",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    workspaceId: uuid("workspace_id"),
    name: text("name").notNull(),
    /** How members may create tasks from the board UI: inline + dialog, dialog only, or disabled. */
    taskAddMode: text("task_add_mode").notNull().default("inline_and_dialog"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("boards_org_idx").on(t.orgId),
    index("idx_boards_workspace").on(t.workspaceId),
  ]
);

export const columns = pgTable(
  "columns",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    boardId: uuid("board_id").notNull(),
    name: text("name").notNull(),
    /** Semantic kind for reporting and workflow rules. */
    columnKind: text("column_kind").notNull().default("active"),
    position: integer("position").notNull().default(0),
    /** When true, this column shows the board quick-add footer (respects board task_add_mode). */
    quickAddEnabled: boolean("quick_add_enabled").notNull().default(true),
  },
  (t) => [index("columns_board_pos_idx").on(t.boardId, t.position)]
);

export const columnTransitions = pgTable(
  "column_transitions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    boardId: uuid("board_id").notNull(),
    fromColumnId: uuid("from_column_id").notNull(),
    toColumnId: uuid("to_column_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_column_transitions_board").on(t.boardId),
    uniqueIndex("idx_column_transitions_unique").on(t.boardId, t.fromColumnId, t.toColumnId),
  ]
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    workspaceId: uuid("workspace_id"),
    boardId: uuid("board_id").notNull(),
    columnId: uuid("column_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    priority: priorityEnum("priority").notNull().default("medium"),
    dueDate: timestamp("due_date", { withTimezone: true }),
    originalEstimateMinutes: integer("original_estimate_minutes"),
    remainingEstimateMinutes: integer("remaining_estimate_minutes"),
    /** Set when a task enters a done column so analytics can exclude completed work explicitly. */
    completedAt: timestamp("completed_at", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    recurrenceType: text("recurrence_type"),
    recurrenceConfig: jsonb("recurrence_config"),
    recurrenceTemplateId: uuid("recurrence_template_id"),
    recurrenceLastGeneratedAt: timestamp("recurrence_last_generated_at", { withTimezone: true }),
    /** Cross-org delegation links */
    delegatedFromTaskId: uuid("delegated_from_task_id"),
    delegatedFromOrgId: uuid("delegated_from_org_id"),
    delegatedToOrgId: uuid("delegated_to_org_id"),
    delegatedToUserId: uuid("delegated_to_user_id"),
  },
  (t) => [
    index("tasks_org_idx").on(t.orgId),
    index("idx_tasks_workspace").on(t.workspaceId),
    index("tasks_board_col_pos_idx").on(t.boardId, t.columnId, t.position),
    index("tasks_due_idx").on(t.dueDate),
    index("idx_tasks_completed_at").on(t.completedAt),
    index("idx_tasks_recurrence_template").on(t.recurrenceTemplateId),
    index("idx_tasks_recurrence_type").on(t.recurrenceType),
    index("idx_tasks_org_created_at").on(t.orgId, t.createdAt),
    index("idx_tasks_org_completed_at").on(t.orgId, t.completedAt),
    index("idx_tasks_board_created_at").on(t.boardId, t.createdAt),
    index("idx_tasks_board_completed_at").on(t.boardId, t.completedAt),
    index("idx_tasks_delegated_from").on(t.delegatedFromTaskId),
    uniqueIndex("uq_tasks_delegated_from_org")
      .on(t.delegatedFromTaskId, t.orgId)
      .where(sql`${t.delegatedFromTaskId} is not null`),
  ]
);

export const taskWorklogs = pgTable(
  "task_worklogs",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    orgId: uuid("org_id"),
    workspaceId: uuid("workspace_id"),
    authorUserId: uuid("author_user_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    minutesSpent: integer("minutes_spent").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_worklogs_task").on(t.taskId),
    index("idx_task_worklogs_workspace").on(t.workspaceId),
    index("idx_task_worklogs_author").on(t.authorUserId),
    index("idx_task_worklogs_started_at").on(t.startedAt),
    index("idx_task_worklogs_org_started_at").on(t.orgId, t.startedAt),
    index("idx_task_worklogs_workspace_started_at").on(t.workspaceId, t.startedAt),
    index("idx_task_worklogs_author_started_at").on(t.authorUserId, t.startedAt),
  ]
);

export const labels = pgTable(
  "labels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    boardId: uuid("board_id").notNull(),
    name: text("name").notNull(),
    color: text("color"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_labels_board").on(t.boardId),
    index("idx_labels_board_position").on(t.boardId, t.position),
  ]
);

export const taskLabels = pgTable(
  "task_labels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    labelId: uuid("label_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_labels_task").on(t.taskId),
    index("idx_task_labels_label").on(t.labelId),
    uniqueIndex("idx_task_labels_unique").on(t.taskId, t.labelId),
  ]
);

export const taskCustomers = pgTable(
  "task_customers",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_customers_task").on(t.taskId),
    index("idx_task_customers_customer").on(t.customerId),
    uniqueIndex("idx_task_customers_unique").on(t.taskId, t.customerId),
  ]
);

/** Many-to-many: equal co-assignees on a task (app enforces max via TASK_ASSIGNEES). */
export const taskAssignees = pgTable(
  "task_assignees",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    userId: uuid("user_id").notNull(),
    /** When true, this assignee was injected upstream by a delegating contractor and cannot be removed downstream */
    isUpstreamLocked: boolean("is_upstream_locked").default(false).notNull(),
    sourceOrgId: uuid("source_org_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_assignees_task").on(t.taskId),
    index("idx_task_assignees_user").on(t.userId),
    index("idx_task_assignees_source_org").on(t.sourceOrgId),
    uniqueIndex("idx_task_assignees_unique").on(t.taskId, t.userId),
  ]
);

/** Many-to-many: collaborators on a task */
export const taskCollaborators = pgTable(
  "task_collaborators",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    userId: uuid("user_id").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_collaborators_task").on(t.taskId),
    index("idx_task_collaborators_user").on(t.userId),
    uniqueIndex("idx_task_collaborators_unique").on(t.taskId, t.userId),
  ]
);

/** Pending invitations for collaborators to be auto-assigned to tasks upon accepting */
export const taskCollaboratorInvitations = pgTable(
  "task_collaborator_invitations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    email: text("email").notNull(),
    invitedByUserId: uuid("invited_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_task_collab_inv_email").on(t.email),
    index("idx_task_collab_inv_task").on(t.taskId),
    uniqueIndex("idx_task_collab_inv_task_email").on(t.taskId, t.email),
  ]
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    recipientUserId: uuid("recipient_user_id").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    meta: jsonb("meta"),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_notifications_recipient").on(t.recipientUserId),
    index("idx_notifications_recipient_read").on(t.recipientUserId, t.readAt),
    index("idx_notifications_recipient_archived").on(t.recipientUserId, t.archivedAt),
    uniqueIndex("uq_notifications_recipient_dedupe")
      .on(t.recipientUserId, t.dedupeKey)
      .where(sql`${t.dedupeKey} IS NOT NULL`),
  ]
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),
    workspaceId: uuid("workspace_id"),
    actorUserId: uuid("actor_user_id").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(),
    meta: jsonb("meta"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_org_idx").on(t.orgId),
    index("idx_audit_workspace").on(t.workspaceId),
    index("audit_entity_idx").on(t.entityType, t.entityId),
    index("idx_audit_org_created_at").on(t.orgId, t.createdAt),
    index("idx_audit_workspace_created_at").on(t.workspaceId, t.createdAt),
  ]
);
