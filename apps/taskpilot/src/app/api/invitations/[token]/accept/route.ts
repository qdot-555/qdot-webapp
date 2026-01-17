import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { organizations, memberships, invitations, profiles, workspaces, invitationBranches, branchMemberships, branches } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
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
  console.log(`[POST /api/invitations/${token}/accept] === ACCEPT REQUEST STARTED ===`);

  const user = await getServerUser();
  if (!user) {
    console.log(`[POST /api/invitations/${token}/accept] Unauthorized - no user`);
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  console.log(`[POST /api/invitations/${token}/accept] User authenticated: ${user.id}`);

  // Validate token format
  const tokenValidation = validateTokenFormat(token);
  if (!tokenValidation.valid) {
    console.log(`[POST /api/invitations/${token}/accept] Invalid token format`);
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
      console.log(`[POST /api/invitations/${token}/accept] User profile not found`);
      return NextResponse.json(
        { ok: false, error: "User profile not found" },
        { status: 404 }
      );
    }

    const userEmail = userProfile[0].email.toLowerCase();
    console.log(`[POST /api/invitations/${token}/accept] User email: ${userEmail}`);

    // Find invitation by token
    const invitation = await db
      .select()
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);

    if (!invitation[0]) {
      console.log(`[POST /api/invitations/${token}/accept] Invitation not found in DB`);
      return NextResponse.json(
        { ok: false, error: "Invitation not found" },
        { status: 404 }
      );
    }

    const inv = invitation[0];

    // Log invitation status for debugging
    console.log(`[POST /api/invitations/${token}/accept] Invitation found:`, {
      id: inv.id,
      email: inv.email,
      status: inv.status,
      orgId: inv.orgId,
      acceptedAt: inv.acceptedAt?.toISOString(),
      acceptedByUserId: inv.acceptedByUserId,
    });

    // Verify email matches
    if (inv.email.toLowerCase() !== userEmail) {
      console.log(`[Accept Invitation] Email mismatch: invitation=${inv.email}, user=${userEmail}`);
      return NextResponse.json(
        { ok: false, error: "This invitation was sent to a different email address" },
        { status: 403 }
      );
    }

    // Check if invitation can be accepted
    const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
    if (!canAcceptInvitation(inv.status, expiresAt)) {
      const effectiveStatus = getEffectiveInvitationStatus(inv.status, expiresAt);
      console.log(`[Accept Invitation] Cannot accept: status=${inv.status}, effectiveStatus=${effectiveStatus}`);
      return NextResponse.json(
        { ok: false, error: `Cannot accept invitation: ${effectiveStatus}` },
        { status: 410 }
      );
    }

    // Check if user is already a member
    const existingMembership = await db
      .select({ id: memberships.id })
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
      // User is already a member - DON'T mark invitation as accepted
      // They might want to use this invitation link again or share it
      // The invitation should only be marked accepted when successfully processed
      console.warn(
        `User ${user.id} attempted to accept invitation ${inv.id} but is already a member of org ${inv.orgId}`
      );

      return NextResponse.json(
        { ok: false, error: "You are already a member of this organization" },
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
    console.log(`[POST /api/invitations/${token}/accept] Creating membership...`);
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
    console.log(`[POST /api/invitations/${token}/accept] Membership created: ${newMembership.id}`);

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
      console.log(`[POST /api/invitations/${token}/accept] Creating ${invBranchAssignments.length} branch memberships...`);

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

      console.log(`[POST /api/invitations/${token}/accept] Branch memberships created`);
    }

    // Mark invitation as accepted
    console.log(`[POST /api/invitations/${token}/accept] Marking invitation as accepted...`);
    await db
      .update(invitations)
      .set({
        status: "accepted",
        acceptedByUserId: user.id,
        acceptedAt: new Date(),
      })
      .where(eq(invitations.id, inv.id));
    console.log(`[POST /api/invitations/${token}/accept] === ACCEPT COMPLETED SUCCESSFULLY ===`);

    // Get organization details for response
    const org = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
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
        organization: org[0] ? {
          id: org[0].id,
          name: org[0].name,
          slug: org[0].slug,
        } : null,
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

