import { pgTable, uuid, text, timestamp, integer, pgEnum, jsonb, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const priorityEnum = pgEnum("priority", ["low", "medium", "high", "urgent"]);

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("org_name_idx").on(t.name)]
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    userId: uuid("user_id").notNull(), // references auth.users(id) in Supabase (cannot FK here)
    role: text("role").notNull().default("member"), // owner | admin | member | viewer
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("m_org_user_idx").on(t.orgId, t.userId),
    index("m_user_idx").on(t.userId),
  ]
);

export const boards = pgTable(
  "boards",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("boards_org_idx").on(t.orgId)]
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

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    boardId: uuid("board_id").notNull(),
    columnId: uuid("column_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    priority: priorityEnum("priority").notNull().default("medium"),
    assigneeUserId: uuid("assignee_user_id"), // Supabase auth.users(id)
    dueDate: timestamp("due_date", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tasks_org_idx").on(t.orgId),
    index("tasks_board_col_pos_idx").on(t.boardId, t.columnId, t.position),
    index("tasks_assignee_idx").on(t.assigneeUserId),
    index("tasks_due_idx").on(t.dueDate),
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

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    actorUserId: uuid("actor_user_id").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(),
    meta: jsonb("meta"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_org_idx").on(t.orgId), index("audit_entity_idx").on(t.entityType, t.entityId)]
);


export const profiles = pgTable(
  "profiles",
  {
    email: text("email").primaryKey(),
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("profiles_email_idx").on(t.email)]
);

export const companyProfiles = pgTable(
  "company_profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull().unique(), // One company profile per organization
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
    branchInfo: jsonb("branch_info"), // Array of branch objects
    isDefault: text("is_default").default("false"), // "true" or "false" - marks default company
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("company_profiles_org_idx").on(t.orgId),
    index("company_profiles_name_idx").on(t.companyName),
  ]
);

