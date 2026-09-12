/**
 * Centralized Type Definitions for TaskPilot
 * 
 * This file contains all shared types used across the application.
 * Import types from here rather than duplicating them across files.
 * 
 * @module types
 */

import type { 
  workspaces, 
  organizations, 
  memberships, 
  boards, 
  columns, 
  tasks,
  taskConversationMessages, 
  profiles, 
  companyProfiles,
  companyGstRegistrations,
  companyMsmeHistory,
  companyCreditDaysHistory,
  companyPriceLevels,
  branches,
  branchMemberships,
  invitations,
  invitationBranches,
  auditLog
} from "@/db/schema";

// ============================================================================
// API Response Types
// ============================================================================

/** Standard success response wrapper */
export interface ApiSuccessResponse<T = unknown> {
  ok: true;
  data?: T;
  [key: string]: unknown;  // Allow additional fields like 'task', 'workspace', etc.
}

/** Standard error response */
export interface ApiErrorResponse {
  ok: false;
  error: string;
  code?: string;  // Optional error code for programmatic handling
}

/** Union type for all API responses */
export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse;

// ============================================================================
// Authentication & Authorization Types
// ============================================================================

/** User from Supabase auth */
export interface AppUser {
  readonly id: string;
  readonly email: string;
}

/** User role in workspace */
export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

/** Workspace type */
export type WorkspaceType = "personal" | "organization";

/** Membership status */
export type MembershipStatus = "pending" | "active" | "suspended" | "removed";

/** Invitation status */
export type InvitationStatus = "pending" | "accepted" | "declined" | "expired" | "revoked";

/** Signup source */
export type SignupSource = "direct" | "invitation";

/** Branch type */
export type BranchType = "department" | "office" | "team" | "custom";

/** Branch role */
export type BranchRole = "branch_admin" | "branch_member";

/** Task priority */
export type TaskPriority = "low" | "medium" | "high" | "urgent";

/** User context with profile and workspace */
export interface UserContext {
  readonly id: string;
  readonly email: string;
  readonly profile: {
    id: string;
    displayName: string | null;
    avatarUrl: string | null;
    activeWorkspaceId: string | null;
    signupSource: SignupSource | null;
  } | null;
  readonly activeWorkspace: {
    id: string;
    type: WorkspaceType;
    name: string;
    slug: string | null;
    role: WorkspaceRole;
    orgId: string | null;
  } | null;
}

/** Workspace context for scoped API operations */
export interface WorkspaceContext {
  workspaceId: string;
  workspaceType: WorkspaceType;
  workspaceName: string;
  role: WorkspaceRole;
  orgId: string | null;
}

/** Request with workspace context attached */
export interface WorkspaceRequest {
  user: AppUser;
  workspace: WorkspaceContext;
}

// ============================================================================
// Database Entity Types (Inferred from Drizzle Schema)
// ============================================================================

/** Workspace entity from database */
export type Workspace = typeof workspaces.$inferSelect;

/** Workspace insert type */
export type WorkspaceInsert = typeof workspaces.$inferInsert;

/** Organization entity from database */
export type Organization = typeof organizations.$inferSelect;

/** Organization insert type */
export type OrganizationInsert = typeof organizations.$inferInsert;

/** Membership entity from database */
export type Membership = typeof memberships.$inferSelect;

/** Membership insert type */
export type MembershipInsert = typeof memberships.$inferInsert;

/** Board entity from database */
export type Board = typeof boards.$inferSelect;

/** Board insert type */
export type BoardInsert = typeof boards.$inferInsert;

/** Column entity from database */
export type Column = typeof columns.$inferSelect;

/** Column insert type */
export type ColumnInsert = typeof columns.$inferInsert;

/** Task entity from database */
export type Task = typeof tasks.$inferSelect;

/** Task insert type */
export type TaskInsert = typeof tasks.$inferInsert;

/** Conversation message entity from database */
export type ConversationMessage = typeof taskConversationMessages.$inferSelect;

/** Conversation message insert type */
export type ConversationMessageInsert = typeof taskConversationMessages.$inferInsert;

/** Profile entity from database */
export type Profile = typeof profiles.$inferSelect;

/** Profile insert type */
export type ProfileInsert = typeof profiles.$inferInsert;

/** Company profile entity from database */
export type CompanyProfile = typeof companyProfiles.$inferSelect;

/** Company profile insert type */
export type CompanyProfileInsert = typeof companyProfiles.$inferInsert;

/** Company GST registration entity from database */
export type CompanyGstRegistration = typeof companyGstRegistrations.$inferSelect;

/** Company GST registration insert type */
export type CompanyGstRegistrationInsert = typeof companyGstRegistrations.$inferInsert;

/** MSME history entity */
export type CompanyMsmeHistory = typeof companyMsmeHistory.$inferSelect;

/** Credit days history entity */
export type CompanyCreditDaysHistory = typeof companyCreditDaysHistory.$inferSelect;

/** Price level entity */
export type CompanyPriceLevel = typeof companyPriceLevels.$inferSelect;

/** Branch entity from database */
export type Branch = typeof branches.$inferSelect;

/** Branch insert type */
export type BranchInsert = typeof branches.$inferInsert;

/** Branch membership entity from database */
export type BranchMembership = typeof branchMemberships.$inferSelect;

/** Branch membership insert type */
export type BranchMembershipInsert = typeof branchMemberships.$inferInsert;

/** Invitation entity from database */
export type Invitation = typeof invitations.$inferSelect;

/** Invitation insert type */
export type InvitationInsert = typeof invitations.$inferInsert;

/** Invitation branch entity from database */
export type InvitationBranch = typeof invitationBranches.$inferSelect;

/** Invitation branch insert type */
export type InvitationBranchInsert = typeof invitationBranches.$inferInsert;

/** Audit log entity from database */
export type AuditLog = typeof auditLog.$inferSelect;

/** Audit log insert type */
export type AuditLogInsert = typeof auditLog.$inferInsert;

// ============================================================================
// Pagination Types
// ============================================================================

/** Pagination parameters */
export interface PaginationParams {
  page?: number;
  perPage?: number;
}

/** Paginated response wrapper */
export interface PaginatedResponse<T> {
  ok: true;
  data: T[];
  pagination: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
  };
}

// ============================================================================
// Common Request/Response Types
// ============================================================================

/** Standard list response */
export interface ListResponse<T> {
  ok: true;
  data: T[];
  count?: number;
}

/** Standard single item response */
export interface ItemResponse<T> {
  ok: true;
  data: T;
}

/** Standard delete response */
export interface DeleteResponse {
  ok: true;
  message?: string;
}

/** Standard update response */
export interface UpdateResponse<T> {
  ok: true;
  data: T;
  message?: string;
}

// ============================================================================
// Utility Types
// ============================================================================

/** Make specific properties optional */
export type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/** Make specific properties required */
export type RequiredBy<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

/** Exclude null from type */
export type NonNullable<T> = Exclude<T, null | undefined>;

/** Extract non-null properties from type */
export type NonNullableFields<T> = {
  [P in keyof T]: NonNullable<T[P]>;
};

// ============================================================================
// Re-export commonly used types from auth.ts for convenience
// ============================================================================

export type { AppUser as User } from "@/lib/auth";
export type { UserContext as FullUserContext } from "@/lib/auth";
export type { WorkspaceContext as FullWorkspaceContext } from "@/lib/auth";

