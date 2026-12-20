import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import {
  organizations,
  memberships,
  workspaces,
  invitations,
  branches,
  branchMemberships,
  invitationBranches,
  boards,
  columns,
  columnTransitions,
  labels,
  tasks,
  taskConversationMessages,
  taskCustomers,
  taskAssignees,
  taskLabels,
  customers,
  customerPortalInvites,
  credentialCustomValues,
  credentialTypeValues,
  credentialEntries,
  credentialCustomColumns,
  storageFolderMap,
  storageConnections,
  fileExplorerEntries,
  auditLog,
  companyProfiles,
  profiles
} from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { collaborationOrgDeleteBlock } from "@/lib/tasks/collaboration-delete-guards";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

// Schema for updating organization
const UpdateOrgSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  organizationCode: z
    .string()
    .min(1, "Organization code is required")
    .max(10, "Organization code must be 10 characters or less")
    .regex(/^[A-Z0-9-]+$/, "Organization code must contain only uppercase letters, numbers, and hyphens")
    .transform((val) => val.toUpperCase())
    .optional(),
  description: z.string().max(500).optional(),
  logoUrl: z.string().url().optional().nullable(),
});

/**
 * GET /api/organizations/[orgId]
 * Get organization details (requires membership)
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  try {
    // Check user has access to this organization
    const membership = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (!membership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    // Get organization details
    const org = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        organizationCode: organizations.organizationCode,
        orgIdentifier: organizations.orgIdentifier,
        slug: organizations.slug,
        description: organizations.description,
        logoUrl: organizations.logoUrl,
        ownerUserId: organizations.ownerUserId,
        setupComplete: organizations.setupComplete,
        onboardingStep: organizations.onboardingStep,
        setupCompletedAt: organizations.setupCompletedAt,
        hasInvitedMembers: organizations.hasInvitedMembers,
        hasCreatedBranches: organizations.hasCreatedBranches,
        hasCompletedProfile: organizations.hasCompletedProfile,
        createdAt: organizations.createdAt,
        updatedAt: organizations.updatedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);

    if (!org[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      organization: {
        ...org[0],
        role: membership[0].role,
        isOwner: org[0].ownerUserId === user.id,
        deepLink: `/org/${org[0].orgIdentifier}`,
        createdAt: org[0].createdAt?.toISOString(),
        updatedAt: org[0].updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error fetching organization:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch organization" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/organizations/[orgId]
 * Update organization details (owner only)
 */
export async function PATCH(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateOrgSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  try {
    // Verify user is the owner or admin
    const membership = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id)))
      .limit(1);

    if (!membership[0]) {
      return NextResponse.json(
        { ok: false, error: "You are not a member of this organization" },
        { status: 403 }
      );
    }

    // Only owner and admin can update organization settings
    if (membership[0].role !== "owner" && membership[0].role !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Only organization owners and admins can update settings" },
        { status: 403 }
      );
    }

    // If updating organization code, check if it's already taken
    if (parse.data.organizationCode) {
      const existingCode = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(and(
          eq(organizations.organizationCode, parse.data.organizationCode),
          sql`${organizations.id} != ${orgId}`
        ))
        .limit(1);

      if (existingCode[0]) {
        return NextResponse.json(
          { ok: false, error: "Organization code is already taken. Please choose a different code." },
          { status: 409 }
        );
      }
    }

    // Update organization
    const [updated] = await db
      .update(organizations)
      .set({
        ...parse.data,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId))
      .returning();

    return NextResponse.json({
      ok: true,
      organization: {
        id: updated.id,
        name: updated.name,
        organizationCode: updated.organizationCode,
        slug: updated.slug,
        description: updated.description,
        logoUrl: updated.logoUrl,
        updatedAt: updated.updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error updating organization:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update organization" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/organizations/[orgId]
 * Delete organization and all associated data (owner only)
 *
 * This endpoint performs a comprehensive cascade deletion of all organization data:
 * - Pre-deletion validation (owner check, data summary)
 * - Atomic transaction-based deletion in correct order
 * - User profile cleanup (activeWorkspaceId updates)
 * - Audit trail creation
 *
 * @returns Deletion summary with counts of deleted records
 */
export async function DELETE(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  try {
    // ========================================================================
    // STEP 1: PRE-DELETION VALIDATION
    // ========================================================================

    // Verify organization exists and user is the owner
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
      return NextResponse.json(
        { ok: false, error: "Organization not found" },
        { status: 404 }
      );
    }

    // Only the owner can delete the organization
    if (org[0].ownerUserId !== user.id) {
      return NextResponse.json(
        { ok: false, error: "Only the organization owner can delete the organization" },
        { status: 403 }
      );
    }

    // Collaborations are kept as a record for the other organization too.
    const kept = await collaborationOrgDeleteBlock(db, orgId);
    if (kept) return NextResponse.json({ ok: false, error: kept }, { status: 409 });

    // ========================================================================
    // STEP 2: GATHER PRE-DELETION STATISTICS
    // ========================================================================

    // Get counts for deletion summary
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

    // Get list of affected user IDs for profile cleanup
    const affectedUsers = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(eq(memberships.orgId, orgId));

    const affectedUserIds = affectedUsers.map(u => u.userId);

    // ========================================================================
    // STEP 3: ATOMIC CASCADE DELETION IN TRANSACTION
    // ========================================================================

    await db.transaction(async (tx) => {
      // 3.0: Delete file explorer entries
      await tx
        .delete(fileExplorerEntries)
        .where(eq(fileExplorerEntries.orgId, orgId));

      // 3.1: Delete task-related dependencies
      await tx
        .delete(taskConversationMessages)
        .where(
          sql`${taskConversationMessages.taskId} IN (
            SELECT id FROM ${tasks} WHERE ${tasks.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(taskCustomers)
        .where(
          sql`${taskCustomers.taskId} IN (
            SELECT id FROM ${tasks} WHERE ${tasks.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(taskAssignees)
        .where(
          sql`${taskAssignees.taskId} IN (
            SELECT id FROM ${tasks} WHERE ${tasks.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(taskLabels)
        .where(
          sql`${taskLabels.taskId} IN (
            SELECT id FROM ${tasks} WHERE ${tasks.orgId} = ${orgId}
          )`
        );

      // 3.2: Delete tasks
      await tx
        .delete(tasks)
        .where(eq(tasks.orgId, orgId));

      // 3.3: Delete column transitions, labels, and columns
      await tx
        .delete(columnTransitions)
        .where(
          sql`${columnTransitions.boardId} IN (
            SELECT id FROM ${boards} WHERE ${boards.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(labels)
        .where(
          sql`${labels.boardId} IN (
            SELECT id FROM ${boards} WHERE ${boards.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(columns)
        .where(
          sql`${columns.boardId} IN (
            SELECT id FROM ${boards} WHERE ${boards.orgId} = ${orgId}
          )`
        );

      // 3.4: Delete boards
      await tx
        .delete(boards)
        .where(eq(boards.orgId, orgId));

      // 3.5: Delete credential values and entries (before customers due to NOT NULL FK)
      await tx
        .delete(credentialCustomValues)
        .where(
          sql`${credentialCustomValues.entryId} IN (
            SELECT id FROM ${credentialEntries} WHERE ${credentialEntries.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(credentialTypeValues)
        .where(
          sql`${credentialTypeValues.entryId} IN (
            SELECT id FROM ${credentialEntries} WHERE ${credentialEntries.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(credentialEntries)
        .where(eq(credentialEntries.orgId, orgId));

      await tx
        .delete(credentialCustomColumns)
        .where(eq(credentialCustomColumns.orgId, orgId));

      // 3.6: Delete customer dependencies & customers
      await tx
        .delete(customerPortalInvites)
        .where(
          sql`${customerPortalInvites.customerId} IN (
            SELECT id FROM ${customers} WHERE ${customers.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(customers)
        .where(eq(customers.orgId, orgId));

      // 3.7: Delete storage connections and folder maps
      await tx
        .delete(storageFolderMap)
        .where(
          sql`${storageFolderMap.connectionId} IN (
            SELECT id FROM ${storageConnections} WHERE ${storageConnections.orgId} = ${orgId}
          )`
        );

      await tx
        .delete(storageConnections)
        .where(eq(storageConnections.orgId, orgId));

      // 3.8: Delete audit log entries
      await tx
        .delete(auditLog)
        .where(eq(auditLog.orgId, orgId));

      // 3.9: Delete company profiles
      await tx
        .delete(companyProfiles)
        .where(eq(companyProfiles.orgId, orgId));

      // 3.7: Delete invitation branches (depends on invitations)
      // This will be cascaded by FK, but we delete explicitly for clarity
      await tx
        .delete(invitationBranches)
        .where(
          sql`${invitationBranches.invitationId} IN (
            SELECT id FROM ${invitations} WHERE ${invitations.orgId} = ${orgId}
          )`
        );

      // 3.8: Delete invitations
      await tx
        .delete(invitations)
        .where(eq(invitations.orgId, orgId));

      // 3.9: Delete branch memberships (depends on branches)
      // This will be cascaded by FK, but we delete explicitly for clarity
      await tx
        .delete(branchMemberships)
        .where(
          sql`${branchMemberships.branchId} IN (
            SELECT id FROM ${branches} WHERE ${branches.orgId} = ${orgId}
          )`
        );

      // 3.10: Delete branches (has CASCADE FK constraint)
      await tx
        .delete(branches)
        .where(eq(branches.orgId, orgId));

      // 3.11: Delete memberships
      await tx
        .delete(memberships)
        .where(eq(memberships.orgId, orgId));

      // 3.12: Update user profiles - clear activeWorkspaceId if it points to this org's workspace
      // Get workspace IDs for this org
      const orgWorkspaces = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(eq(workspaces.orgId, orgId));

      const orgWorkspaceIds = orgWorkspaces.map(w => w.id);

      if (orgWorkspaceIds.length > 0) {
        // For each affected user, find their personal workspace or another org workspace
        for (const userId of affectedUserIds) {
          const userProfile = await tx
            .select({ activeWorkspaceId: profiles.activeWorkspaceId })
            .from(profiles)
            .where(eq(profiles.userId, userId))
            .limit(1);

          // If user's active workspace is one of the org's workspaces, switch them
          if (userProfile[0] && orgWorkspaceIds.includes(userProfile[0].activeWorkspaceId!)) {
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
                updatedAt: new Date()
              })
              .where(eq(profiles.userId, userId));
          }
        }
      }

      // 3.13: Delete workspaces
      await tx
        .delete(workspaces)
        .where(eq(workspaces.orgId, orgId));

      // 3.14: Finally, delete the organization itself
      await tx
        .delete(organizations)
        .where(eq(organizations.id, orgId));
    });

    // ========================================================================
    // STEP 4: RETURN DELETION SUMMARY
    // ========================================================================

    return NextResponse.json({
      ok: true,
      message: "Organization deleted successfully",
      deletedOrganization: {
        id: org[0].id,
        name: org[0].name,
      },
      deletionSummary: {
        members: memberCount?.count || 0,
        invitations: invitationCount?.count || 0,
        branches: branchCount?.count || 0,
        boards: boardCount?.count || 0,
        tasks: taskCount?.count || 0,
        workspaces: workspaceCount?.count || 0,
        affectedUsers: affectedUserIds.length,
      },
    });

  } catch (error) {
    console.error("Error deleting organization:", error);

    // Provide more specific error messages
    let errorMessage = "Failed to delete organization";
    let statusCode = 500;

    if (error instanceof Error) {
      const errorMsg = error.message.toLowerCase();
      if (errorMsg.includes("foreign key") || errorMsg.includes("constraint")) {
        errorMessage = "Cannot delete organization due to data dependencies. Please contact support.";
        statusCode = 409;
      } else if (errorMsg.includes("not found")) {
        errorMessage = "Organization not found";
        statusCode = 404;
      }
    }

    return NextResponse.json(
      { ok: false, error: errorMessage },
      { status: statusCode }
    );
  }
}
