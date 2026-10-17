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
import { eq, and, or, inArray } from "drizzle-orm";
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
    // Get user's email from profile or auth session
    const userProfile = await db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    const emailCandidate = userProfile[0]?.email || user.email;
    if (!emailCandidate) {
      return NextResponse.json(
        { ok: false, error: "No email associated with current user account" },
        { status: 400 }
      );
    }

    const userEmail = emailCandidate.toLowerCase().trim();

    // Ensure profile row exists if missing
    if (!userProfile[0]) {
      await db
        .insert(profiles)
        .values({
          userId: user.id,
          email: userEmail,
          displayName: userEmail.split("@")[0],
        })
        .onConflictDoNothing();
    }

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
      // Find pending task invitations for this user
      const pendingTaskRows = await db
        .select({
          id: taskCollaboratorInvitations.id,
          taskId: taskCollaboratorInvitations.taskId,
          invitedByUserId: taskCollaboratorInvitations.invitedByUserId,
          taskOrgId: tasks.orgId,
          boardId: tasks.boardId,
          workspaceId: tasks.workspaceId,
        })
        .from(taskCollaboratorInvitations)
        .innerJoin(tasks, eq(tasks.id, taskCollaboratorInvitations.taskId))
        .where(
          and(
            eq(taskCollaboratorInvitations.email, userEmail),
            or(
              eq(tasks.orgId, inv.orgId),
              inv.invitedByUserId
                ? eq(taskCollaboratorInvitations.invitedByUserId, inv.invitedByUserId)
                : eq(tasks.orgId, inv.orgId)
            )
          )
        );

      let redirectUrl: string | null = null;
      let targetWorkspaceId: string | null = existingMembership[0].workspaceId;
      let targetOrgId = inv.orgId;

      if (pendingTaskRows.length > 0) {
        for (const p of pendingTaskRows) {
          await db
            .insert(taskCollaborators)
            .values({
              taskId: p.taskId,
              userId: user.id,
            })
            .onConflictDoNothing({ target: [taskCollaborators.taskId, taskCollaborators.userId] });

          if (p.taskOrgId && p.taskOrgId !== inv.orgId) {
            const [existingUpstreamMem] = await db
              .select({ id: memberships.id })
              .from(memberships)
              .where(
                and(
                  eq(memberships.orgId, p.taskOrgId),
                  eq(memberships.userId, user.id),
                  eq(memberships.status, "active")
                )
              )
              .limit(1);

            if (!existingUpstreamMem) {
              const [upstreamWs] = await db
                .select({ id: workspaces.id })
                .from(workspaces)
                .where(and(eq(workspaces.orgId, p.taskOrgId), eq(workspaces.type, "organization")))
                .limit(1);

              await db.insert(memberships).values({
                orgId: p.taskOrgId,
                userId: user.id,
                workspaceId: upstreamWs?.id,
                role: "collaborator",
                status: "active",
                invitedByUserId: inv.invitedByUserId,
              });
            }
          }

          try {
            await syncCrossOrgTaskDelegation(db, {
              sourceTaskId: p.taskId,
              sourceOrgId: p.taskOrgId ?? inv.orgId,
              collaboratorUserIds: [user.id],
              delegatorUserId: p.invitedByUserId ?? inv.invitedByUserId ?? user.id,
            });
          } catch (e) {
            console.error("Cross-org delegation sync failed:", e);
          }
        }

        const pIds = pendingTaskRows.map((p) => p.id);
        await db.delete(taskCollaboratorInvitations).where(inArray(taskCollaboratorInvitations.id, pIds));

        const firstTask = pendingTaskRows[0];
        if (firstTask.boardId) {
          redirectUrl = `/board/${firstTask.boardId}?task=${firstTask.taskId}`;
        }
        if (firstTask.taskOrgId) {
          targetOrgId = firstTask.taskOrgId;
          const [tWs] = await db
            .select({ id: workspaces.id })
            .from(workspaces)
            .where(and(eq(workspaces.orgId, targetOrgId), eq(workspaces.type, "organization")))
            .limit(1);
          if (tWs?.id) {
            targetWorkspaceId = tWs.id;
          }
        }
      }

      const org = await db
        .select({
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          orgIdentifier: organizations.orgIdentifier,
        })
        .from(organizations)
        .where(eq(organizations.id, targetOrgId))
        .limit(1);

      return NextResponse.json(
        {
          ok: false,
          error: "You are already a member of this organization",
          code: "already_member",
          redirectUrl,
          membership: {
            organization: org[0]
              ? {
                  id: org[0].id,
                  name: org[0].name,
                  slug: org[0].slug,
                  orgIdentifier: org[0].orgIdentifier,
                }
              : null,
            workspaceId: targetWorkspaceId ?? null,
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

    // Find pending task invitations created for this user by inviter or in this organization
    const orgPendingTaskInvites = await db
      .select({
        id: taskCollaboratorInvitations.id,
        taskId: taskCollaboratorInvitations.taskId,
        invitedByUserId: taskCollaboratorInvitations.invitedByUserId,
        taskOrgId: tasks.orgId,
        boardId: tasks.boardId,
        workspaceId: tasks.workspaceId,
      })
      .from(taskCollaboratorInvitations)
      .innerJoin(tasks, eq(tasks.id, taskCollaboratorInvitations.taskId))
      .where(
        and(
          eq(taskCollaboratorInvitations.email, userEmail),
          or(
            eq(tasks.orgId, inv.orgId),
            inv.invitedByUserId
              ? eq(taskCollaboratorInvitations.invitedByUserId, inv.invitedByUserId)
              : eq(tasks.orgId, inv.orgId)
          )
        )
      );

    const pendingInviteIds = orgPendingTaskInvites.map((p) => p.id);

    // Run membership creation and task link updates in transaction
    const newMembership = await db.transaction(async (tx) => {
      // 1. Create membership in inviter's organization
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

      // 4. Auto-assign collaborator to pending tasks
      for (const p of orgPendingTaskInvites) {
        await tx
          .insert(taskCollaborators)
          .values({
            taskId: p.taskId,
            userId: user.id,
          })
          .onConflictDoNothing({ target: [taskCollaborators.taskId, taskCollaborators.userId] });

        // If task is in an upstream org (e.g. client workspace), ensure task-gated collaborator membership exists
        if (p.taskOrgId && p.taskOrgId !== inv.orgId) {
          const [existingUpstreamMem] = await tx
            .select({ id: memberships.id })
            .from(memberships)
            .where(
              and(
                eq(memberships.orgId, p.taskOrgId),
                eq(memberships.userId, user.id),
                eq(memberships.status, "active")
              )
            )
            .limit(1);

          if (!existingUpstreamMem) {
            const [upstreamWs] = await tx
              .select({ id: workspaces.id })
              .from(workspaces)
              .where(and(eq(workspaces.orgId, p.taskOrgId), eq(workspaces.type, "organization")))
              .limit(1);

            await tx.insert(memberships).values({
              orgId: p.taskOrgId,
              userId: user.id,
              workspaceId: upstreamWs?.id,
              role: "collaborator",
              status: "active",
              invitedByUserId: inv.invitedByUserId,
            });
          }
        }
      }

      // 5. Delete consumed task invitations
      if (pendingInviteIds.length > 0) {
        await tx
          .delete(taskCollaboratorInvitations)
          .where(inArray(taskCollaboratorInvitations.id, pendingInviteIds));
      }

      return createdMembership;
    });

    // 6. Ensure collaborator membership exists in inviter's home org(s) circle
    if (inv.invitedByUserId) {
      try {
        const inviterHomeOrgs = await db
          .select({ orgId: memberships.orgId })
          .from(memberships)
          .where(
            and(
              eq(memberships.userId, inv.invitedByUserId),
              eq(memberships.status, "active"),
              inArray(memberships.role, ["owner", "admin"])
            )
          );

        for (const homeOrg of inviterHomeOrgs) {
          if (homeOrg.orgId && homeOrg.orgId !== inv.orgId) {
            const [existingHomeMem] = await db
              .select({ id: memberships.id })
              .from(memberships)
              .where(
                and(
                  eq(memberships.orgId, homeOrg.orgId),
                  eq(memberships.userId, user.id),
                  eq(memberships.status, "active")
                )
              )
              .limit(1);

            if (!existingHomeMem) {
              const [homeWs] = await db
                .select({ id: workspaces.id })
                .from(workspaces)
                .where(and(eq(workspaces.orgId, homeOrg.orgId), eq(workspaces.type, "organization")))
                .limit(1);

              await db.insert(memberships).values({
                orgId: homeOrg.orgId,
                userId: user.id,
                workspaceId: homeWs?.id,
                role: "collaborator",
                status: "active",
                invitedByUserId: inv.invitedByUserId,
              });
            }
          }
        }
      } catch (homeOrgErr) {
        console.error("Failed to link accepted collaborator to inviter home org:", homeOrgErr);
      }
    }

    // 7. Trigger cross-org task delegation sync for each accepted task
    for (const p of orgPendingTaskInvites) {
      try {
        await syncCrossOrgTaskDelegation(db, {
          sourceTaskId: p.taskId,
          sourceOrgId: p.taskOrgId ?? inv.orgId,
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

    let redirectUrl: string | null = null;
    let targetWorkspaceId: string | null = orgWorkspace[0]?.id ?? null;
    let targetOrgId = inv.orgId;

    if (orgPendingTaskInvites.length > 0) {
      const firstTask = orgPendingTaskInvites[0];
      if (firstTask.boardId) {
        redirectUrl = `/board/${firstTask.boardId}?task=${firstTask.taskId}`;
      }
      if (firstTask.taskOrgId) {
        targetOrgId = firstTask.taskOrgId;
        const [targetWs] = await db
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(and(eq(workspaces.orgId, targetOrgId), eq(workspaces.type, "organization")))
          .limit(1);
        if (targetWs?.id) {
          targetWorkspaceId = targetWs.id;
        }
      }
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
      .where(eq(organizations.id, targetOrgId))
      .limit(1);

    return NextResponse.json({
      ok: true,
      message: "Successfully joined organization",
      redirectUrl,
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
        workspaceId: targetWorkspaceId,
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
