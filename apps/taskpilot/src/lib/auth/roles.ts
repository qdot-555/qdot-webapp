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
 * True if the role may manage organization-level collaborators and their memberships.
 * Only owner and admin can manage collaborators.
 */
export function canManageCollaborators(role: OrgMembershipRole): boolean {
  return role === "owner" || role === "admin";
}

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
