import { pgEnum } from "drizzle-orm/pg-core";

export const priorityEnum = pgEnum("priority", ["low", "medium", "high", "urgent"]);
export const workspaceTypeEnum = pgEnum("workspace_type", ["personal", "organization"]);
export const membershipRoleEnum = pgEnum("membership_role", ["owner", "admin", "member", "viewer", "collaborator"]);
export const membershipStatusEnum = pgEnum("membership_status", ["pending", "active", "suspended", "removed"]);
export const invitationStatusEnum = pgEnum("invitation_status", ["pending", "accepted", "declined", "expired", "revoked"]);
export const signupSourceEnum = pgEnum("signup_source", ["direct", "invitation"]);
export const branchTypeEnum = pgEnum("branch_type", ["department", "office", "team", "custom"]);
export const branchRoleEnum = pgEnum("branch_role", ["branch_admin", "branch_member"]);
export const credentialColumnTypeEnum = pgEnum("credential_column_type", ["text", "number", "date", "url", "email", "boolean", "password"]);
export const balanceTypeEnum = pgEnum("balance_type", ["debit", "credit"]);
