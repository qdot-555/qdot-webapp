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
  contractorRoster,
} from "@/db/schema";
import { eq, and, inArray, asc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { collaborationOrgsFor, connectCollaboratorInvitation } from "@/lib/invitations/collaborator-invitation";
import { needsOrgChoice } from "@/lib/invitations/org-choice";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";
import { sendPartnershipRequest } from "@/lib/invitations/partnership-request";
import { loadInvitationTask } from "@/lib/invitations/task-invitation";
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
      .select({ email: profiles.email, displayName: profiles.displayName })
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

    // Handle B2B Collaborator invitations (Organization to Organization link)
    if (inv.role === "collaborator") {
      // The invitee may belong to several organizations: they choose which one the invitation
      // goes to (GET /api/invitations/[token] lists them).
      const body = (await req.json().catch(() => null)) as { recipientOrgId?: unknown } | null;
      const requestedOrgId = typeof body?.recipientOrgId === "string" ? body.recipientOrgId : null;
      const orgOptions = await collaborationOrgsFor(db, user.id, inv.orgId);
      if (requestedOrgId && !orgOptions.some((o) => o.orgId === requestedOrgId)) {
        return NextResponse.json(
          {
            ok: false,
            error: "You can only choose an organization you belong to",
            code: "invalid_recipient_org",
            collaborationOrgs: orgOptions,
          },
          { status: 403 }
        );
      }
      if (!requestedOrgId && needsOrgChoice(orgOptions)) {
        return NextResponse.json(
          {
            ok: false,
            error: "Choose which of your organizations this invitation is for",
            code: "org_selection_required",
            collaborationOrgs: orgOptions,
          },
          { status: 409 }
        );
      }
      const recipientOrgId = requestedOrgId ?? orgOptions[0]?.orgId ?? null;
      const recipientOption = orgOptions.find((o) => o.orgId === recipientOrgId) ?? null;
      const recipientOrgName = recipientOption?.name ?? null;

      const [invOrg] = await db
        .select({ id: organizations.id, name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, inv.orgId))
        .limit(1);
      const inviterName = invOrg?.name || "the partner organization";

      if (!recipientOrgId) {
        // No organization yet: accepted, and kept (not archived) until they create one; creating
        // it connects the two organizations (POST /api/organizations).
        await db
          .update(invitations)
          .set({ status: "accepted", acceptedByUserId: user.id, acceptedAt: new Date() })
          .where(eq(invitations.id, inv.id));
        return NextResponse.json({
          ok: true,
          message: `Accepted. Create your organization to finish connecting with ${inviterName}.`,
          redirectUrl: "/dashboard",
          isCollaboratorLink: true,
          awaitingOrganization: true,
          inviterOrganizationName: inviterName,
        });
      }

      if (recipientOption && !recipientOption.canConnect) {
        // Only a member there: the invitation becomes a request to that organization, which its
        // owners/admins answer (as when the email is used by someone in just that organization).
        const [inviterProfile] = await db
          .select({ displayName: profiles.displayName, email: profiles.email })
          .from(profiles)
          .where(eq(profiles.userId, inv.invitedByUserId))
          .limit(1);
        const travelling = await loadInvitationTask(db, inv.id);
        await sendPartnershipRequest(db, {
          sourceOrgId: inv.orgId,
          sourceOrgName: inviterName,
          targetOrgId: recipientOption.orgId,
          targetOrgName: recipientOption.name,
          requestedByUserId: inv.invitedByUserId,
          requestedByName: inviterProfile?.displayName || inviterProfile?.email || "An administrator",
          invitedEmail: inv.email,
          recipientUserId: null,
          taskId: travelling?.taskId ?? null,
        });
        await db
          .update(invitations)
          .set({ status: "accepted", acceptedByUserId: user.id, acceptedAt: new Date(), archivedAt: new Date() })
          .where(eq(invitations.id, inv.id));
        return NextResponse.json({
          ok: true,
          message: `Sent to ${recipientOption.name}. Its owners or admins will decide.`,
          redirectUrl: "/dashboard",
          isCollaboratorLink: true,
          requestSent: true,
          inviterOrganizationName: inviterName,
          recipientOrganization: { id: recipientOption.orgId, name: recipientOption.name },
        });
      }

      await connectCollaboratorInvitation(db, {
        invitation: { id: inv.id, orgId: inv.orgId, email: inv.email, invitedByUserId: inv.invitedByUserId },
        recipientOrgId,
        userId: user.id,
      });

      await db
        .update(invitations)
        .set({
          status: "accepted",
          acceptedByUserId: user.id,
          acceptedAt: new Date(),
          archivedAt: new Date(),
        })
        .where(eq(invitations.id, inv.id));

      // Open the invitee's own organization (they are not a member of the inviter's).
      const [ownOrgWs] = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(
          and(
            eq(workspaces.orgId, recipientOrgId),
            eq(workspaces.type, "organization")
          )
        )
        .limit(1);

      const targetWorkspaceId = ownOrgWs?.id ?? null;
      if (targetWorkspaceId) {
        await db
          .update(profiles)
          .set({
            activeWorkspaceId: targetWorkspaceId,
            updatedAt: new Date(),
          })
          .where(eq(profiles.userId, user.id));
        await setWorkspaceCookie(targetWorkspaceId);
      }

      return NextResponse.json({
        ok: true,
        message: `Successfully connected with ${inviterName} as collaborator`,
        redirectUrl: "/board",
        workspaceId: targetWorkspaceId,
        isCollaboratorLink: true,
        recipientOrganization: recipientOrgId ? { id: recipientOrgId, name: recipientOrgName } : null,
      });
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
      // Maintain contractor roster linking inviter -> user:
      if (inv.invitedByUserId) {
        await db
          .insert(contractorRoster)
          .values({
            contractorUserId: inv.invitedByUserId,
            collaboratorUserId: user.id,
            email: userEmail,
            displayName: userProfile[0]?.displayName || userEmail.split("@")[0],
          })
          .onConflictDoUpdate({
            target: [contractorRoster.contractorUserId, contractorRoster.email],
            set: {
              collaboratorUserId: user.id,
              displayName: userProfile[0]?.displayName || userEmail.split("@")[0],
              updatedAt: new Date(),
            },
          });
      }

      let redirectUrl = `/dashboard`;
      let targetWorkspaceId = existingMembership[0].workspaceId;
      const targetOrgId = inv.orgId;

      // Mark invitation as accepted
      await db
        .update(invitations)
        .set({
          status: "accepted",
          acceptedByUserId: user.id,
          acceptedAt: new Date(),
        })
        .where(eq(invitations.id, inv.id));

      if (!redirectUrl) {
        redirectUrl = `/dashboard`;
      }

      if (targetWorkspaceId) {
        await db
          .update(profiles)
          .set({
            activeWorkspaceId: targetWorkspaceId,
            updatedAt: new Date(),
          })
          .where(eq(profiles.userId, user.id));
        await setWorkspaceCookie(targetWorkspaceId);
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

      return NextResponse.json({
        ok: true,
        message: "Successfully joined organization",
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
      });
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

    // Run membership creation and roster updates in transaction
    const newMembership = await db.transaction(async (tx) => {
      // 1. Create membership in invitation's organization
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

      // 4. Link contractor_roster entries to this user
      await tx
        .update(contractorRoster)
        .set({
          collaboratorUserId: user.id,
          updatedAt: new Date(),
        })
        .where(eq(contractorRoster.email, userEmail));

      if (inv.invitedByUserId) {
        await tx
          .insert(contractorRoster)
          .values({
            contractorUserId: inv.invitedByUserId,
            collaboratorUserId: user.id,
            email: userEmail,
            displayName: userProfile[0]?.displayName || userEmail.split("@")[0],
          })
          .onConflictDoUpdate({
            target: [contractorRoster.contractorUserId, contractorRoster.email],
            set: {
              collaboratorUserId: user.id,
              displayName: userProfile[0]?.displayName || userEmail.split("@")[0],
              updatedAt: new Date(),
            },
          });
      }

      return createdMembership;
    });

    const assignedBranches = invBranchAssignments.map((ba) => ({
      id: ba.branchId,
      name: ba.branchName,
      role: ba.branchRole,
      isPrimary: ba.isPrimary,
    }));

    const redirectUrl = `/dashboard`;
    const targetWorkspaceId = orgWorkspace[0]?.id ?? null;
    const targetOrgId = inv.orgId;

    if (targetWorkspaceId) {
      await db
        .update(profiles)
        .set({
          activeWorkspaceId: targetWorkspaceId,
          updatedAt: new Date(),
        })
        .where(eq(profiles.userId, user.id));
      await setWorkspaceCookie(targetWorkspaceId);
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
