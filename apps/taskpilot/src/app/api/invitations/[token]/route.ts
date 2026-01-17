import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { organizations, invitations, profiles, invitationBranches, branches } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import {
  validateTokenFormat,
  getEffectiveInvitationStatus,
  isInvitationExpired,
} from "@/lib/invitation-tokens";

type RouteContext = {
  params: Promise<{ token: string }>;
};

/**
 * GET /api/invitations/[token]
 * Get invitation details by token (PUBLIC - no auth required)
 * Used for invitation landing page before sign-in
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const { token } = await context.params;

  // Validate token format
  const tokenValidation = validateTokenFormat(token);
  if (!tokenValidation.valid) {
    return NextResponse.json(
      { ok: false, error: tokenValidation.message },
      { status: 400 }
    );
  }

  try {
    console.log(`[GET /api/invitations/${token}] Fetching invitation details`);

    // Find invitation by token
    const invitation = await db
      .select({
        id: invitations.id,
        orgId: invitations.orgId,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
        invitedByUserId: invitations.invitedByUserId,
      })
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);

    if (!invitation[0]) {
      console.log(`[GET /api/invitations/${token}] Invitation not found`);
      return NextResponse.json(
        { ok: false, error: "Invitation not found" },
        { status: 404 }
      );
    }

    const inv = invitation[0];
    const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
    const effectiveStatus = getEffectiveInvitationStatus(inv.status, expiresAt);

    console.log(`[GET /api/invitations/${token}] Found invitation:`, {
      id: inv.id,
      email: inv.email,
      dbStatus: inv.status,
      effectiveStatus,
      expiresAt: inv.expiresAt?.toISOString(),
    });

    // Check if invitation is still valid
    if (effectiveStatus !== "pending") {
      console.log(`[GET /api/invitations/${token}] Invitation not pending - returning 410`);
      return NextResponse.json({
        ok: false,
        error: effectiveStatus === "expired"
          ? "This invitation has expired"
          : effectiveStatus === "accepted"
          ? "This invitation has already been accepted"
          : effectiveStatus === "declined"
          ? "This invitation has been declined"
          : "This invitation is no longer valid",
        invitation: {
          status: effectiveStatus,
        },
      }, { status: 410 }); // 410 Gone
    }

    // Get organization details
    const org = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        logoUrl: organizations.logoUrl,
        description: organizations.description,
      })
      .from(organizations)
      .where(eq(organizations.id, inv.orgId))
      .limit(1);

    if (!org[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found" },
        { status: 404 }
      );
    }

    // Get inviter profile
    const inviter = await db
      .select({
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        email: profiles.email,
      })
      .from(profiles)
      .where(eq(profiles.userId, inv.invitedByUserId))
      .limit(1);

    // Get branch assignments for this invitation
    const branchAssignments = await db
      .select({
        branchId: invitationBranches.branchId,
        branchRole: invitationBranches.branchRole,
        isPrimary: invitationBranches.isPrimary,
        branchName: branches.name,
        branchType: branches.type,
      })
      .from(invitationBranches)
      .innerJoin(branches, eq(branches.id, invitationBranches.branchId))
      .where(eq(invitationBranches.invitationId, inv.id));

    console.log(`[GET /api/invitations/${token}] Returning valid invitation for org: ${org[0].name} with ${branchAssignments.length} branches`);

    return NextResponse.json({
      ok: true,
      invitation: {
        id: inv.id,
        email: inv.email,
        role: inv.role,
        status: effectiveStatus,
        expiresAt: inv.expiresAt?.toISOString(),
        organization: {
          id: org[0].id,
          name: org[0].name,
          logoUrl: org[0].logoUrl,
          description: org[0].description,
        },
        invitedBy: inviter[0] ? {
          displayName: inviter[0].displayName,
          avatarUrl: inviter[0].avatarUrl,
        } : null,
        branches: branchAssignments.map((ba) => ({
          id: ba.branchId,
          name: ba.branchName,
          type: ba.branchType,
          role: ba.branchRole,
          isPrimary: ba.isPrimary,
        })),
      },
    });
  } catch (error) {
    console.error("Error fetching invitation by token:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitation" },
      { status: 500 }
    );
  }
}

