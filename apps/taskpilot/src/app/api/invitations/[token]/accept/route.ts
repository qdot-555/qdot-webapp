import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import {
  organizations,
  memberships,
  invitations,
  profiles,
  workspaces,
  invitationBranches,
  branchMemberships,
  branches,
  taskCollaboratorInvitations,
  taskCollaborators,
  taskAssignees,
  tasks,
} from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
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

    const userEmail = userProfile[0].email.toLowerCase().trim();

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
    if (inv.email.toLowerCase().trim() !== userEmail) {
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

    // Get branch assignments from invitation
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

    // Find pending task invitations strictly scoped to this organization
    const orgPendingTaskInvites = await db
      .select({
        id: taskCollaboratorInvitations.id,
        taskId: taskCollaboratorInvitations.taskId,
        invitedByUserId: taskCollaboratorInvitations.invitedByUserId,
      })
      .from(taskCollaboratorInvitations)
      .innerJoin(tasks, eq(tasks.id, taskCollaboratorInvitations.taskId))
      .where(
        and(
          eq(taskCollaboratorInvitations.email, userEmail),
          eq(tasks.orgId, inv.orgId)
        )
      );

    const pendingInviteIds = orgPendingTaskInvites.map((p) => p.id);

    // Run membership creation and task link updates in transaction
    const newMembership = await db.transaction(async (tx) => {
      // 1. Create membership
      const [createdMembership] = await tx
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

      // 2. Create branch memberships if any
      if (invBranchAssignments.length > 0) {
        await tx.insert(branchMemberships).values(
          invBranchAssignments.map((ba) => ({
            branchId: ba.branchId,
            membershipId: createdMembership.id,
            role: ba.branchRole,
            isPrimary: ba.isPrimary,
            assignedByUserId: inv.invitedByUserId,
          }))
        );
      }

      // 3. Mark invitation as accepted
      await tx
        .update(invitations)
        .set({
          status: "accepted",
          acceptedByUserId: user.id,
          acceptedAt: new Date(),
          archivedAt: new Date(),
        })
        .where(eq(invitations.id, inv.id));

      // 4. Auto-assign collaborator to pending tasks in THIS organization
      for (const p of orgPendingTaskInvites) {
        await tx
          .insert(taskCollaborators)
          .values({
            taskId: p.taskId,
            userId: user.id,
          })
          .onConflictDoNothing({ target: [taskCollaborators.taskId, taskCollaborators.userId] });

        await tx
          .insert(taskAssignees)
          .values({
            taskId: p.taskId,
            userId: user.id,
          })
          .onConflictDoNothing({ target: [taskAssignees.taskId, taskAssignees.userId] });
      }

      // 5. Delete only this org's consumed task invitations
      if (pendingInviteIds.length > 0) {
        await tx
          .delete(taskCollaboratorInvitations)
          .where(inArray(taskCollaboratorInvitations.id, pendingInviteIds));
      }

      return createdMembership;
    });

    // 6. Trigger cross-org task delegation sync for each accepted task
    for (const p of orgPendingTaskInvites) {
      try {
        await syncCrossOrgTaskDelegation(db, {
          sourceTaskId: p.taskId,
          sourceOrgId: inv.orgId,
          collaboratorUserIds: [user.id],
          delegatorUserId: p.invitedByUserId ?? inv.invitedByUserId ?? user.id,
        });
      } catch (syncErr) {
        console.error("Cross-org delegation sync on invite accept failed:", syncErr);
      }
    }

    const assignedBranches = invBranchAssignments.map((ba) => ({
      id: ba.branchId,
      name: ba.branchName,
      role: ba.branchRole,
      isPrimary: ba.isPrimary,
    }));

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
