/**
 * Organization Deletion Helper Functions
 * 
 * This module provides reusable functions for organization deletion operations,
 * including pre-deletion validation, data summary, and user cleanup logic.
 */

import { db } from "@/data/store";
import {
  organizations,
  memberships,
  invitations,
  branches,
  boards,
  tasks,
  workspaces,
  profiles,
} from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

/**
 * Organization deletion summary
 */
export interface OrganizationDeletionSummary {
  members: number;
  invitations: number;
  branches: number;
  boards: number;
  tasks: number;
  workspaces: number;
  affectedUsers: number;
}

/**
 * Organization deletion validation result
 */
export interface OrganizationDeletionValidation {
  canDelete: boolean;
  isOwner: boolean;
  organizationName: string;
  summary: OrganizationDeletionSummary;
  warnings: string[];
  errors: string[];
}

/**
 * Validate if an organization can be deleted by a user
 * 
 * @param orgId - Organization ID to delete
 * @param userId - User ID attempting the deletion
 * @returns Validation result with summary and warnings
 */
export async function validateOrganizationDeletion(
  orgId: string,
  userId: string
): Promise<OrganizationDeletionValidation> {
  const warnings: string[] = [];
  const errors: string[] = [];

  // Check if organization exists
  const org = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      ownerUserId: organizations.ownerUserId,
    })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);

  if (!org[0]) {
    errors.push("Organization not found");
    return {
      canDelete: false,
      isOwner: false,
      organizationName: "",
      summary: {
        members: 0,
        invitations: 0,
        branches: 0,
        boards: 0,
        tasks: 0,
        workspaces: 0,
        affectedUsers: 0,
      },
      warnings,
      errors,
    };
  }

  const isOwner = org[0].ownerUserId === userId;

  if (!isOwner) {
    errors.push("Only the organization owner can delete the organization");
  }

  // Get deletion summary
  const summary = await getOrganizationDeletionSummary(orgId);

  // Add warnings based on data
  if (summary.members > 1) {
    warnings.push(`${summary.members} members will lose access to this organization`);
  }

  if (summary.invitations > 0) {
    warnings.push(`${summary.invitations} pending invitations will be cancelled`);
  }

  if (summary.tasks > 0) {
    warnings.push(`${summary.tasks} tasks will be permanently deleted`);
  }

  if (summary.boards > 0) {
    warnings.push(`${summary.boards} boards will be permanently deleted`);
  }

  if (summary.branches > 0) {
    warnings.push(`${summary.branches} branches will be permanently deleted`);
  }

  return {
    canDelete: errors.length === 0,
    isOwner,
    organizationName: org[0].name,
    summary,
    warnings,
    errors,
  };
}

/**
 * Get summary of data that will be deleted with an organization
 * 
 * @param orgId - Organization ID
 * @returns Summary of records to be deleted
 */
export async function getOrganizationDeletionSummary(
  orgId: string
): Promise<OrganizationDeletionSummary> {
  const [memberCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(memberships)
    .where(eq(memberships.orgId, orgId));

  const [invitationCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(invitations)
    .where(eq(invitations.orgId, orgId));

  const [branchCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(branches)
    .where(eq(branches.orgId, orgId));

  const [boardCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(boards)
    .where(eq(boards.orgId, orgId));

  const [taskCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tasks)
    .where(eq(tasks.orgId, orgId));

  const [workspaceCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(workspaces)
    .where(eq(workspaces.orgId, orgId));

  const affectedUsers = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(eq(memberships.orgId, orgId));

  return {
    members: memberCount?.count || 0,
    invitations: invitationCount?.count || 0,
    branches: branchCount?.count || 0,
    boards: boardCount?.count || 0,
    tasks: taskCount?.count || 0,
    workspaces: workspaceCount?.count || 0,
    affectedUsers: affectedUsers.length,
  };
}

/**
 * Update user profiles after organization deletion
 * Switches users to their personal workspace if their active workspace was deleted
 *
 * @param affectedUserIds - Array of user IDs who were members of the deleted org
 * @param deletedWorkspaceIds - Array of workspace IDs that were deleted
 * @param tx - Database transaction object
 */
export async function updateUserProfilesAfterOrgDeletion(
  affectedUserIds: string[],
  deletedWorkspaceIds: string[],
  tx: any // Drizzle transaction type
): Promise<number> {
  let updatedCount = 0;

  if (deletedWorkspaceIds.length === 0) {
    return updatedCount;
  }

  for (const userId of affectedUserIds) {
    const userProfile = await tx
      .select({ activeWorkspaceId: profiles.activeWorkspaceId })
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);

    // If user's active workspace is one of the deleted workspaces, switch them
    if (userProfile[0] && deletedWorkspaceIds.includes(userProfile[0].activeWorkspaceId!)) {
      // Find user's personal workspace
      const personalWorkspace = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(
          and(
            eq(workspaces.ownerUserId, userId),
            eq(workspaces.type, "personal")
          )
        )
        .limit(1);

      // Update to personal workspace, or null if not found
      await tx
        .update(profiles)
        .set({
          activeWorkspaceId: personalWorkspace[0]?.id || null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.userId, userId));

      updatedCount++;
    }
  }

  return updatedCount;
}

/**
 * Check if user has other organizations they can access
 *
 * @param userId - User ID to check
 * @param excludeOrgId - Organization ID to exclude from the check
 * @returns True if user has other organizations
 */
export async function userHasOtherOrganizations(
  userId: string,
  excludeOrgId: string
): Promise<boolean> {
  const otherMemberships = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        sql`${memberships.orgId} != ${excludeOrgId}`,
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  return otherMemberships.length > 0;
}

/**
 * Get list of affected user emails for notification purposes
 *
 * @param orgId - Organization ID
 * @returns Array of user emails
 */
export async function getAffectedUserEmails(orgId: string): Promise<string[]> {
  const users = await db
    .select({ email: profiles.email })
    .from(profiles)
    .innerJoin(memberships, eq(memberships.userId, profiles.userId))
    .where(eq(memberships.orgId, orgId));

  return users.map(u => u.email);
}

