import { pgTable, uuid, text, timestamp, integer, jsonb, index, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { branchTypeEnum, branchRoleEnum } from "./enums";

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    parentBranchId: uuid("parent_branch_id"),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    type: branchTypeEnum("type").notNull().default("team"),
    position: integer("position").notNull().default(0),
    depth: integer("depth").notNull().default(0),
    path: text("path"),
    settings: jsonb("settings").default({}),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").notNull(),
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

export const branchMemberships = pgTable(
  "branch_memberships",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    branchId: uuid("branch_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    role: branchRoleEnum("role").notNull().default("branch_member"),
    isPrimary: boolean("is_primary").notNull().default(false),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    assignedByUserId: uuid("assigned_by_user_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_branch_memberships_branch").on(t.branchId),
    index("idx_branch_memberships_membership").on(t.membershipId),
    uniqueIndex("idx_branch_memberships_unique").on(t.branchId, t.membershipId),
    index("idx_branch_memberships_primary").on(t.membershipId, t.isPrimary),
  ]
);

export const invitationBranches = pgTable(
  "invitation_branches",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    invitationId: uuid("invitation_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    branchRole: branchRoleEnum("branch_role").notNull().default("branch_member"),
    isPrimary: boolean("is_primary").notNull().default(false),
  },
  (t) => [
    index("idx_invitation_branches_invitation").on(t.invitationId),
    index("idx_invitation_branches_branch").on(t.branchId),
    uniqueIndex("idx_invitation_branches_unique").on(t.invitationId, t.branchId),
  ]
);
