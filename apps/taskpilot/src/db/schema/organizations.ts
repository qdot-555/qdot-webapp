import { pgTable, uuid, text, timestamp, jsonb, index, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { membershipRoleEnum, membershipStatusEnum, invitationStatusEnum } from "./enums";

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    /**
     * System-generated, unique, never edited: country + 12 random digits + check digit
     * (src/lib/organization-code.ts, migration 0085).
     */
    organizationCode: text("organization_code").notNull(),
    /** ISO 3166-1 alpha-2. Changing it does not change organizationCode. */
    countryCode: text("country_code").notNull().default("IN"),
    orgIdentifier: text("org_identifier").notNull().unique(),
    ownerUserId: uuid("owner_user_id"),
    slug: text("slug").unique(),
    description: text("description"),
    logoUrl: text("logo_url"),
    settings: jsonb("settings").default({}),
    setupComplete: boolean("setup_complete").default(false),
    onboardingStep: text("onboarding_step"),
    setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),
    hasInvitedMembers: boolean("has_invited_members").default(false),
    hasCreatedBranches: boolean("has_created_branches").default(false),
    hasCompletedProfile: boolean("has_completed_profile").default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("org_name_idx").on(t.name),
    index("idx_org_owner").on(t.ownerUserId),
    index("idx_organizations_slug").on(t.slug),
    uniqueIndex("organizations_organization_code_key").on(t.organizationCode),
    uniqueIndex("idx_org_identifier").on(t.orgIdentifier),
  ]
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    email: text("email").notNull(),
    role: membershipRoleEnum("role").notNull().default("member"),
    token: text("token").notNull().unique(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    invitedByUserId: uuid("invited_by_user_id").notNull(),
    acceptedByUserId: uuid("accepted_by_user_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_invitations_org").on(t.orgId),
    index("idx_invitations_email").on(t.email),
    uniqueIndex("idx_invitations_token").on(t.token),
    index("idx_invitations_status").on(t.status),
    index("idx_invitations_expires").on(t.expiresAt),
    index("idx_invitations_org_archived").on(t.orgId, t.archivedAt),
  ]
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id"),
    userId: uuid("user_id").notNull(),
    role: membershipRoleEnum("role").notNull().default("member"),
    status: membershipStatusEnum("status").notNull().default("active"),
    invitedByUserId: uuid("invited_by_user_id"),
    invitationId: uuid("invitation_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("m_org_user_idx").on(t.orgId, t.userId),
    index("m_user_idx").on(t.userId),
    index("idx_memberships_workspace").on(t.workspaceId),
    index("idx_memberships_status").on(t.status),
    index("idx_memberships_org_status").on(t.orgId, t.status),
  ]
);
