/**
 * Role types and pure permission helpers.
 *
 * This module is intentionally free of database, network, and Node-only
 * imports so it can be safely consumed from client components (the rest of
 * `@/lib/auth` transitively pulls in the `postgres` driver, which is not
 * bundleable for the browser).
 */

/** Organization membership role from `memberships` (same enum as workspace org role). */
export type OrgMembershipRole = "owner" | "admin" | "member" | "viewer" | "collaborator";

/**
 * True if role is a collaborator.
 */
export function isCollaboratorRole(role: OrgMembershipRole | string | null | undefined): boolean {
  return role === "collaborator";
}

/**
 * Org-level collaborator management: list, remove, edit profile, assign across tasks.
 * Only owner and admin can manage org-level collaborators.
 */
export function canManageOrgCollaborators(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True if the role may manage organization-level collaborators and their memberships.
 * Alias for canManageOrgCollaborators.
 */
export const canManageCollaborators = canManageOrgCollaborators;

/**
 * True if the role may access org-wide Reports (read-only aggregates).
 */
export function canAccessOrgReports(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True if the role may see every task on a board (not only assigned tasks).
 * Members and viewers are restricted to tasks they are assigned to.
 */
export function canViewAllTasks(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True if the role may access the org File Explorer (customer → FY → files).
 * Same gate as org-wide Reports.
 */
export function canAccessFileExplorer(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True if the role may remove or restore customers on the account.
 */
export function canManageCustomers(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True if the role may create and edit invoices, quotations and payments.
 * Viewers can open billing but not change it.
 */
export function canEditBilling(role: OrgMembershipRole): boolean {
  return role !== "viewer";
}

/**
 * True if the role may do what cannot be quietly undone in billing: cancel an
 * invoice, delete a recorded payment, and change billing settings.
 */
export function canManageBilling(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True if the role may view customer-linked credentials (owner, admin, member).
 * Viewers and external collaborators cannot access credentials.
 */
export function canViewCredentials(role: OrgMembershipRole | string | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

/**
 * True if the role may create, edit, delete, import, export, or manage
 * customer credentials (owner and admin only).
 */
export function canManageCredentials(role: OrgMembershipRole | string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}
