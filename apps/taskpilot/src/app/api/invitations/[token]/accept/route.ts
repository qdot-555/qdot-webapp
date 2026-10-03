import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { organizations, memberships, invitations, profiles, workspaces, invitationBranches, branchMemberships, branches, taskCollaboratorInvitations, taskCollaborators, taskAssignees, tasks } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { syncCrossOrgTaskDelegation } from "@/lib/tasks/cross-org-delegation";
import {
  validateTokenFormat,
  canAcceptInvitation,
  getEffectiveInvitationStatus,
} from "@/lib/invitation-tokens";

type RouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * POST /api/invitations/[token]/accept
 * Accept an invitation (requires authentication)
 * Creates membership and grants workspace access
 */
export async function POST(
  req: NextRequest,
  context: RouteContext
) {
  const { token } = await context.params;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Validate token format
  const tokenValidation = validateTokenFormat(token);
  if (!tokenValidation.valid) {
    return NextResponse.json(
      { ok: false, error: tokenValidation.message },
      { status: 400 }
    );
  }

  try {
    // Get user's email
    const userProfile = await db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    if (!userProfile[0]) {
      return NextResponse.json(
        { ok: false, error: "User profile not found" },
        { status: 404 }
      );
    }

    const userEmail = userProfile[0].email.toLowerCase();

    // Find invitation by token
    const invitation = await db
      .select()
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);

    if (!invitation[0]) {
      return NextResponse.json(
        { ok: false, error: "Invitation not found" },
        { status: 404 }
      );
    }

    const inv = invitation[0];

    // Verify email matches
    if (inv.email.toLowerCase() !== userEmail) {
      return NextResponse.json(
        {
          ok: false,
          error: "This invitation was sent to a different email address",
          code: "email_mismatch",
          inviteEmail: inv.email,
          userEmail,
        },
        { status: 403 }
      );
    }

    // Check if invitation can be accepted
    const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
    if (!canAcceptInvitation(inv.status, expiresAt)) {
      const effectiveStatus = getEffectiveInvitationStatus(inv.status, expiresAt);
      return NextResponse.json(
        { ok: false, error: `Cannot accept invitation: ${effectiveStatus}` },
        { status: 410 }
      );
    }

    // Check if user is already a member
    const existingMembership = await db
      .select({ id: memberships.id, workspaceId: memberships.workspaceId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, inv.orgId),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (existingMembership[0]) {
      const org = await db
        .select({
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          orgIdentifier: organizations.orgIdentifier,
        })
        .from(organizations)
        .where(eq(organizations.id, inv.orgId))
        .limit(1);

      const orgWorkspace = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(
          and(eq(workspaces.orgId, inv.orgId), eq(workspaces.type, "organization"))
        )
        .limit(1);

      return NextResponse.json(
        {
          ok: false,
          error: "You are already a member of this organization",
          code: "already_member",
          membership: {
            organization: org[0]
              ? {
                  id: org[0].id,
                  name: org[0].name,
                  slug: org[0].slug,
                  orgIdentifier: org[0].orgIdentifier,
                }
              : null,
            workspaceId: existingMembership[0].workspaceId ?? orgWorkspace[0]?.id ?? null,
          },
        },
        { status: 409 }
      );
    }

    // Get organization workspace
    const orgWorkspace = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.orgId, inv.orgId),
          eq(workspaces.type, "organization")
        )
      )
      .limit(1);

    // Create membership (transaction would be ideal here)
    const [newMembership] = await db
      .insert(memberships)
      .values({
        orgId: inv.orgId,
        userId: user.id,
        workspaceId: orgWorkspace[0]?.id,
        role: inv.role,
        status: "active",
        invitedByUserId: inv.invitedByUserId,
        invitationId: inv.id,
      })
      .returning();

    // Get branch assignments from invitation and create branch memberships
    const invBranchAssignments = await db
      .select({
        branchId: invitationBranches.branchId,
        branchRole: invitationBranches.branchRole,
        isPrimary: invitationBranches.isPrimary,
        branchName: branches.name,
      })
      .from(invitationBranches)
      .innerJoin(branches, eq(branches.id, invitationBranches.branchId))
      .where(eq(invitationBranches.invitationId, inv.id));

    let assignedBranches: Array<{ id: string; name: string; role: string; isPrimary: boolean }> = [];

    if (invBranchAssignments.length > 0) {
      // Create branch memberships
      await db.insert(branchMemberships).values(
        invBranchAssignments.map((ba) => ({
          branchId: ba.branchId,
          membershipId: newMembership.id,
          role: ba.branchRole,
          isPrimary: ba.isPrimary,
          assignedByUserId: inv.invitedByUserId, // The inviter assigned these branches
        }))
      );

      assignedBranches = invBranchAssignments.map((ba) => ({
        id: ba.branchId,
        name: ba.branchName,
        role: ba.branchRole,
        isPrimary: ba.isPrimary,
      }));
    }

    // Mark invitation as accepted
    await db
      .update(invitations)
      .set({
        status: "accepted",
        acceptedByUserId: user.id,
        acceptedAt: new Date(),
        archivedAt: new Date(),
      })
      .where(eq(invitations.id, inv.id));

    // Auto-assign collaborator to any tasks they were invited to
    const pendingTaskInvites = await db
      .select({ taskId: taskCollaboratorInvitations.taskId })
      .from(taskCollaboratorInvitations)
      .where(eq(taskCollaboratorInvitations.email, userEmail));

    for (const p of pendingTaskInvites) {
      await db
        .insert(taskCollaborators)
        .values({
          taskId: p.taskId,
          userId: user.id,
        })
        .onConflictDoNothing();

      await db
        .insert(taskAssignees)
        .values({
          taskId: p.taskId,
          userId: user.id,
        })
        .onConflictDoNothing();

      const [taskRow] = await db
        .select({ orgId: tasks.orgId })
        .from(tasks)
        .where(eq(tasks.id, p.taskId))
        .limit(1);

      if (taskRow?.orgId) {
        try {
          await syncCrossOrgTaskDelegation(db, {
            sourceTaskId: p.taskId,
            sourceOrgId: taskRow.orgId,
            collaboratorUserIds: [user.id],
            delegatorUserId: inv.invitedByUserId ?? user.id,
          });
        } catch (syncErr) {
          console.error("Cross-org delegation sync on invite accept failed:", syncErr);
        }
      }
    }

    if (pendingTaskInvites.length > 0) {
      await db
        .delete(taskCollaboratorInvitations)
        .where(eq(taskCollaboratorInvitations.email, userEmail));
    }

    // Get organization details for response
    const org = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        orgIdentifier: organizations.orgIdentifier,
      })
      .from(organizations)
      .where(eq(organizations.id, inv.orgId))
      .limit(1);

    return NextResponse.json({
      ok: true,
      message: "Successfully joined organization",
      membership: {
        id: newMembership.id,
        role: newMembership.role,
        organization: org[0]
          ? {
              id: org[0].id,
              name: org[0].name,
              slug: org[0].slug,
              orgIdentifier: org[0].orgIdentifier,
            }
          : null,
        workspaceId: orgWorkspace[0]?.id,
        branches: assignedBranches,
      },
    });
  } catch (error) {
    console.error(`[POST /api/invitations/${token}/accept] ERROR:`, error);
    return NextResponse.json(
      { ok: false, error: "Failed to accept invitation" },
      { status: 500 }
    );
  }
}

