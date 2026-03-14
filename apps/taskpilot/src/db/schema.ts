import { pgTable, uuid, text, timestamp, integer, pgEnum, jsonb, index, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ============================================================================
// ENUMS
// ============================================================================

export const priorityEnum = pgEnum("priority", ["low", "medium", "high", "urgent"]);
export const workspaceTypeEnum = pgEnum("workspace_type", ["personal", "organization"]);
export const membershipRoleEnum = pgEnum("membership_role", ["owner", "admin", "member", "viewer"]);
export const membershipStatusEnum = pgEnum("membership_status", ["pending", "active", "suspended", "removed"]);
export const invitationStatusEnum = pgEnum("invitation_status", ["pending", "accepted", "declined", "expired", "revoked"]);
export const signupSourceEnum = pgEnum("signup_source", ["direct", "invitation"]);

// Branch-related enums
export const branchTypeEnum = pgEnum("branch_type", ["department", "office", "team", "custom"]);
export const branchRoleEnum = pgEnum("branch_role", ["branch_admin", "branch_member"]);

// Credential column type enum
export const credentialColumnTypeEnum = pgEnum("credential_column_type", ["text", "number", "date", "url", "email", "boolean", "password"]);

// ============================================================================
// WORKSPACES TABLE (NEW)
// Central entity for multi-tenancy - represents both personal and org workspaces
// ============================================================================

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    type: workspaceTypeEnum("type").notNull(),
    ownerUserId: uuid("owner_user_id"),  // For personal workspaces - references auth.users
    orgId: uuid("org_id"),               // For organization workspaces - references organizations
    name: text("name").notNull(),
    slug: text("slug").unique(),
    description: text("description"),
    iconUrl: text("icon_url"),
    settings: jsonb("settings").default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_workspaces_owner").on(t.ownerUserId),
    index("idx_workspaces_org").on(t.orgId),
    uniqueIndex("idx_workspaces_slug").on(t.slug),
    index("idx_workspaces_type").on(t.type),
  ]
);

// ============================================================================
// ORGANIZATIONS TABLE (MODIFIED)
// Added: ownerUserId, slug, description, logoUrl, settings, updatedAt
// ============================================================================

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    organizationCode: text("organization_code").notNull(),  // Short code for internal business use (e.g., "ACME", "IBM") - NOT globally unique
    orgIdentifier: text("org_identifier").notNull().unique(),  // Auto-generated unique identifier for deep links (e.g., "xK9mN2pQ")
    ownerUserId: uuid("owner_user_id"),  // User who created this org (users can create multiple organizations)
    slug: text("slug").unique(),
    description: text("description"),
    logoUrl: text("logo_url"),
    settings: jsonb("settings").default({}),

    // Setup progress tracking
    setupComplete: boolean("setup_complete").default(false),
    onboardingStep: text("onboarding_step"),  // 'welcome' | 'team' | 'structure' | 'profile' | 'complete' | null
    setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),

    // Track what's been configured (for progress indicators)
    hasInvitedMembers: boolean("has_invited_members").default(false),
    hasCreatedBranches: boolean("has_created_branches").default(false),
    hasCompletedProfile: boolean("has_completed_profile").default(false),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("org_name_idx").on(t.name),
    index("idx_org_owner").on(t.ownerUserId),  // Index for owner lookups (non-unique: users can own multiple orgs)
    index("idx_organizations_slug").on(t.slug),
    index("idx_org_code").on(t.organizationCode),  // Non-unique index for organization code lookups
    uniqueIndex("idx_org_identifier").on(t.orgIdentifier),  // Unique index for deep link identifier
  ]
);

// ============================================================================
// INVITATIONS TABLE (NEW)
// Track pending and historical invitations to organizations
// ============================================================================

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),  // Organization being invited to
    email: text("email").notNull(),   // Invitee email (may not have account yet)
    role: membershipRoleEnum("role").notNull().default("member"),
    token: text("token").notNull().unique(),  // Secure token for invitation link
    status: invitationStatusEnum("status").notNull().default("pending"),
    invitedByUserId: uuid("invited_by_user_id").notNull(),  // Who sent the invite
    acceptedByUserId: uuid("accepted_by_user_id"),  // User who accepted (set after)
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_invitations_org").on(t.orgId),
    index("idx_invitations_email").on(t.email),
    uniqueIndex("idx_invitations_token").on(t.token),
    index("idx_invitations_status").on(t.status),
    index("idx_invitations_expires").on(t.expiresAt),
  ]
);

// ============================================================================
// MEMBERSHIPS TABLE (MODIFIED)
// Added: workspaceId, status, invitedByUserId, invitationId, updatedAt
// ============================================================================

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id"),  // Links to the org's workspace
    userId: uuid("user_id").notNull(),  // references auth.users(id) in Supabase
    role: membershipRoleEnum("role").notNull().default("member"),
    status: membershipStatusEnum("status").notNull().default("active"),
    invitedByUserId: uuid("invited_by_user_id"),  // Who invited this member
    invitationId: uuid("invitation_id"),  // Link to original invitation
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("m_org_user_idx").on(t.orgId, t.userId),
    index("m_user_idx").on(t.userId),
    index("idx_memberships_workspace").on(t.workspaceId),
    index("idx_memberships_status").on(t.status),
  ]
);

// ============================================================================
// BOARDS TABLE (MODIFIED)
// Added: workspaceId for multi-tenant isolation
// ============================================================================

export const boards = pgTable(
  "boards",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),  // Kept for backward compatibility (nullable for personal workspaces)
    workspaceId: uuid("workspace_id"),  // Primary isolation key
    name: text("name").notNull(),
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
    position: integer("position").notNull().default(0),
  },
  (t) => [index("columns_board_pos_idx").on(t.boardId, t.position)]
);

// ============================================================================
// COLUMN_TRANSITIONS TABLE
// Board workflow: defines allowed task moves (from_column -> to_column)
// Empty = no workflow = all moves allowed
// ============================================================================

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

// ============================================================================
// TASKS TABLE (MODIFIED)
// Added: workspaceId for multi-tenant isolation
// ============================================================================

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),  // Kept for backward compatibility (nullable for personal workspaces)
    workspaceId: uuid("workspace_id"),  // Primary isolation key
    boardId: uuid("board_id").notNull(),
    columnId: uuid("column_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    priority: priorityEnum("priority").notNull().default("medium"),
    assigneeUserId: uuid("assignee_user_id"), // Supabase auth.users(id)
    customerId: uuid("customer_id"), // Optional link to customers table for portal/notifications
    dueDate: timestamp("due_date", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // Recurrence: template tasks have recurrenceType set, recurrenceTemplateId null
    recurrenceType: text("recurrence_type"), // "none" | "daily" | "weekly" | "monthly" | "custom"
    recurrenceConfig: jsonb("recurrence_config"), // { interval?, daysOfWeek?, dayOfMonth?, endDate?, customCron? }
    recurrenceTemplateId: uuid("recurrence_template_id"), // null for templates; set for instances
    recurrenceLastGeneratedAt: timestamp("recurrence_last_generated_at", { withTimezone: true }),
  },
  (t) => [
    index("tasks_org_idx").on(t.orgId),
    index("idx_tasks_workspace").on(t.workspaceId),
    index("tasks_board_col_pos_idx").on(t.boardId, t.columnId, t.position),
    index("tasks_assignee_idx").on(t.assigneeUserId),
    index("idx_tasks_customer").on(t.customerId),
    index("tasks_due_idx").on(t.dueDate),
    index("idx_tasks_recurrence_template").on(t.recurrenceTemplateId),
    index("idx_tasks_recurrence_type").on(t.recurrenceType),
  ]
);

// ============================================================================
// LABELS TABLE (NEW)
// Board-scoped labels for task categorization (e.g. Bug, Feature, Urgent)
// ============================================================================

export const labels = pgTable(
  "labels",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    boardId: uuid("board_id").notNull(),
    name: text("name").notNull(),
    color: text("color"), // Optional hex or tailwind color class
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_labels_board").on(t.boardId),
    index("idx_labels_board_position").on(t.boardId, t.position),
  ]
);

// ============================================================================
// TASK_LABELS TABLE (NEW)
// Many-to-many: tasks can have multiple labels
// ============================================================================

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

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    taskId: uuid("task_id").notNull(),
    authorUserId: uuid("author_user_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("comments_task_idx").on(t.taskId)]
);

// ============================================================================
// NOTIFICATIONS TABLE
// In-app notifications for assignees, customers, etc.
// ============================================================================

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    recipientUserId: uuid("recipient_user_id").notNull(), // auth user who sees this
    type: text("type").notNull(), // e.g. "task_created"
    title: text("title").notNull(),
    body: text("body"),
    meta: jsonb("meta"), // optional entity_type, entity_id, etc.
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_notifications_recipient").on(t.recipientUserId),
    index("idx_notifications_recipient_read").on(t.recipientUserId, t.readAt),
    index("idx_notifications_recipient_archived").on(t.recipientUserId, t.archivedAt),
  ]
);

// ============================================================================
// AUDIT LOG TABLE (MODIFIED)
// Added: workspaceId for multi-tenant isolation
// ============================================================================

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id"),  // Kept for backward compatibility (nullable)
    workspaceId: uuid("workspace_id"),  // Primary isolation key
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
  ]
);


// ============================================================================
// PROFILES TABLE (MODIFIED)
// Changed: primary key from email to id, added userId, signupSource, activeWorkspaceId
// ============================================================================

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull().unique(),  // Links to auth.users
    email: text("email").notNull().unique(),
    displayName: text("display_name"),
    jobTitle: text("job_title"),
    department: text("department"),
    phoneNumber: text("phone_number"),
    pinCode: text("pin_code"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    address: text("address"),
    pan: text("pan"),
    consentGiven: text("consent_given").default("false"), // "true" or "false"
    bio: text("bio"),
    avatarUrl: text("avatar_url"),
    // Bank Details
    bankAccountNumber: text("bank_account_number"),
    ifscCode: text("ifsc_code"),
    accountType: text("account_type"), // "savings" | "current" | "salary"
    accountHolderType: text("account_holder_type"), // "primary" | "joint"
    // Multi-tenancy fields
    signupSource: signupSourceEnum("signup_source").default("direct"),  // How user signed up
    activeWorkspaceId: uuid("active_workspace_id"),  // User's current workspace
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("profiles_email_idx").on(t.email),
    uniqueIndex("idx_profiles_user_id").on(t.userId),
    index("idx_profiles_active_workspace").on(t.activeWorkspaceId),
  ]
);

// ============================================================================
// COMPANY PROFILES TABLE (MODIFIED)
// Added: workspaceId for multi-tenant isolation
// ============================================================================

export const companyProfiles = pgTable(
  "company_profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").unique(), // One company profile per organization (nullable for personal)
    workspaceId: uuid("workspace_id"),  // Primary isolation key
    companyName: text("company_name").notNull(),
    logoUrl: text("logo_url"),
    tagline: text("tagline"),
    tradeName: text("trade_name"),
    gstNumber: text("gst_number"),
    panNumber: text("pan_number"),
    address: text("address"),
    companyEmail: text("company_email"),
    companyPhone: text("company_phone"),
    businessType: text("business_type"),
    website: text("website"),
    billingAddress: text("billing_address"),
    shippingAddress: text("shipping_address"),
    subsidiaryInfo: jsonb("subsidiary_info"), // Array of subsidiary company objects
    branchInfo: jsonb("branch_info"), // DEPRECATED: Use branches table with type='office' instead. See /api/organizations/[orgId]/offices
    isDefault: text("is_default").default("false"), // "true" or "false" - marks default company
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("company_profiles_org_idx").on(t.orgId),
    index("idx_company_profiles_workspace").on(t.workspaceId),
    index("company_profiles_name_idx").on(t.companyName),
  ]
);

// ============================================================================
// BRANCHES TABLE (NEW)
// Hierarchical branch structure for organizations (departments, offices, teams)
// ============================================================================

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),  // Organization this branch belongs to
    parentBranchId: uuid("parent_branch_id"),  // Self-referencing for hierarchy (null = root branch)
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    type: branchTypeEnum("type").notNull().default("team"),  // department | office | team | custom
    position: integer("position").notNull().default(0),  // Ordering within parent
    depth: integer("depth").notNull().default(0),  // Hierarchy depth (0 = root)
    path: text("path"),  // Materialized path for efficient subtree queries (e.g., '/root-id/parent-id/self-id')
    settings: jsonb("settings").default({}),  // Future extensibility (color, icon, etc.)
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").notNull(),  // User who created this branch
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_branches_org").on(t.orgId),
    index("idx_branches_parent").on(t.parentBranchId),
    index("idx_branches_org_active").on(t.orgId, t.isActive),
    index("idx_branches_type").on(t.orgId, t.type),
    index("idx_branches_path").on(t.path),
    index("idx_branches_depth").on(t.orgId, t.depth),
    index("idx_branches_hierarchy").on(t.orgId, t.parentBranchId, t.position),
    uniqueIndex("idx_branches_org_slug").on(t.orgId, t.slug),
    uniqueIndex("idx_branches_org_parent_name").on(t.orgId, t.parentBranchId, t.name),
  ]
);

// ============================================================================
// BRANCH MEMBERSHIPS TABLE (NEW)
// Many-to-many relationship between organization members and branches
// ============================================================================

export const branchMemberships = pgTable(
  "branch_memberships",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    branchId: uuid("branch_id").notNull(),  // References branches(id)
    membershipId: uuid("membership_id").notNull(),  // References memberships(id)
    role: branchRoleEnum("role").notNull().default("branch_member"),  // branch_admin | branch_member
    isPrimary: boolean("is_primary").notNull().default(false),  // User's default/primary branch
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    assignedByUserId: uuid("assigned_by_user_id"),  // Who assigned this member to the branch
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_branch_memberships_branch").on(t.branchId),
    index("idx_branch_memberships_membership").on(t.membershipId),
    uniqueIndex("idx_branch_memberships_unique").on(t.branchId, t.membershipId),
    index("idx_branch_memberships_primary").on(t.membershipId, t.isPrimary),
  ]
);

// ============================================================================
// INVITATION BRANCHES TABLE (NEW)
// Track which branches an invitation targets (for Phase 2 integration)
// ============================================================================

export const invitationBranches = pgTable(
  "invitation_branches",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    invitationId: uuid("invitation_id").notNull(),  // References invitations(id)
    branchId: uuid("branch_id").notNull(),  // References branches(id)
    branchRole: branchRoleEnum("branch_role").notNull().default("branch_member"),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (t) => [
    index("idx_invitation_branches_invitation").on(t.invitationId),
    index("idx_invitation_branches_branch").on(t.branchId),
    uniqueIndex("idx_invitation_branches_unique").on(t.invitationId, t.branchId),
  ]
);

// ============================================================================
// BALANCE TYPE ENUM
// Used for customer opening balance (debit or credit)
// ============================================================================

export const balanceTypeEnum = pgEnum("balance_type", ["debit", "credit"]);

// ============================================================================
// CUSTOMERS TABLE (NEW)
// Customer profiles with individual and company information
// ============================================================================

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),  // Organization this customer belongs to
    workspaceId: uuid("workspace_id"),  // Primary isolation key for multi-tenancy

    // Individual Customer Details (Required)
    customerName: text("customer_name").notNull(),
    phoneNumber: text("phone_number").notNull(),
    email: text("email").notNull(),

    // Company Details (Optional)
    companyName: text("company_name"),
    companyAddress: text("company_address"),
    companyPhone: text("company_phone"),
    gstin: text("gstin"),  // GST Identification Number

    // Financial Fields (Optional)
    openingBalance: text("opening_balance"),  // Stored as string to preserve decimal precision
    balanceType: balanceTypeEnum("balance_type"),  // "debit" or "credit"

    // Metadata
    isActive: boolean("is_active").notNull().default(true),
    userId: uuid("user_id"),  // Linked auth user for portal login and in-app notifications
    createdByUserId: uuid("created_by_user_id").notNull(),  // User who created this customer
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_customers_org").on(t.orgId),
    index("idx_customers_workspace").on(t.workspaceId),
    index("idx_customers_name").on(t.customerName),
    index("idx_customers_email").on(t.email),
    index("idx_customers_company").on(t.companyName),
    index("idx_customers_gstin").on(t.gstin),
    index("idx_customers_active").on(t.orgId, t.isActive),
    index("idx_customers_user").on(t.userId),
  ]
);

// ============================================================================
// CUSTOMER PORTAL INVITES TABLE
// Token-based invites for customers to access the portal
// ============================================================================

export const customerPortalInvites = pgTable(
  "customer_portal_invites",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    customerId: uuid("customer_id").notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_customer_portal_invites_customer").on(t.customerId),
    uniqueIndex("idx_customer_portal_invites_token").on(t.token),
    index("idx_customer_portal_invites_expires").on(t.expiresAt),
  ]
);

// ============================================================================
// CREDENTIAL MANAGEMENT TABLES
// Secure storage for external application credentials (FSS, portals, etc.)
// ============================================================================

/**
 * Credential types (sheets) - e.g. Income Tax, TDS, LEI, GST, FSSAI, etc.
 */
export const credentialTypes = pgTable(
  "credential_types",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_credential_types_position").on(t.position)]
);

/**
 * Column definitions per credential type
 * column_key: maps to fixed fields (companyName, userIdValue, password, etc.) or "custom" for credential_type_values
 */
export const credentialTypeColumns = pgTable(
  "credential_type_columns",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    typeId: uuid("type_id").notNull(),
    columnName: text("column_name").notNull(),
    columnKey: text("column_key").notNull(),
    columnType: text("column_type").notNull().default("text"),
    position: integer("position").notNull().default(0),
    isPasswordColumn: boolean("is_password_column").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_type_columns_type").on(t.typeId),
    index("idx_credential_type_columns_position").on(t.typeId, t.position),
  ]
);

/**
 * Type-specific custom values (for columns with column_key = "custom")
 */
export const credentialTypeValues = pgTable(
  "credential_type_values",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    entryId: uuid("entry_id").notNull(),
    columnId: uuid("column_id").notNull(),
    value: text("value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_type_values_entry").on(t.entryId),
    index("idx_credential_type_values_column").on(t.columnId),
  ]
);

/**
 * Custom column definitions for credential entries per organization
 * Each org can define their own additional columns (legacy - used when credential_type_id is null)
 */
export const credentialCustomColumns = pgTable(
  "credential_custom_columns",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    columnName: text("column_name").notNull(),
    columnType: credentialColumnTypeEnum("column_type").notNull().default("text"),
    position: integer("position").notNull().default(0),
    isRequired: boolean("is_required").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_custom_columns_org").on(t.orgId),
    index("idx_credential_custom_columns_position").on(t.orgId, t.position),
  ]
);

/**
 * Main credential entries table
 * Stores external application credentials with encrypted passwords
 */
export const credentialEntries = pgTable(
  "credential_entries",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    credentialTypeId: uuid("credential_type_id"),
    serialNumber: integer("serial_number").notNull(),
    companyName: text("company_name").notNull(),
    userIdValue: text("user_id_value"),  // The login username
    passwordEncrypted: text("password_encrypted"),  // Encrypted password
    applicationRefNo: text("application_ref_no"),
    fssLicenseNo: text("fss_license_no"),
    phoneNumber: text("phone_number"),
    mailId: text("mail_id"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_entries_org").on(t.orgId),
    index("idx_credential_entries_type").on(t.credentialTypeId),
    index("idx_credential_entries_serial").on(t.orgId, t.serialNumber),
    index("idx_credential_entries_company").on(t.orgId, t.companyName),
  ]
);

/**
 * Custom column values for credential entries
 * Stores the actual values for custom columns defined per org
 */
export const credentialCustomValues = pgTable(
  "credential_custom_values",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    entryId: uuid("entry_id").notNull(),
    columnId: uuid("column_id").notNull(),
    value: text("value"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_credential_custom_values_entry").on(t.entryId),
    index("idx_credential_custom_values_column").on(t.columnId),
  ]
);

// ============================================================================
// TASK DELEGATION HISTORY
// Tracks who assigned/reassigned/unassigned tasks and when
// ============================================================================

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

// ============================================================================
// USER PREFERENCES
// Stores user customizations (credential manager layout, etc.) as flexible JSONB
// ============================================================================

export const userPreferences = pgTable(
  "user_preferences",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull().unique(),
    preferences: jsonb("preferences").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_user_preferences_user_id").on(t.userId)]
);

