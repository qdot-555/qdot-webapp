import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { invitations, profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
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
 * POST /api/invitations/[token]/decline
 * Decline an invitation (requires authentication)
 */
export async function POST(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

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
        { ok: false, error: "This invitation was sent to a different email address" },
        { status: 403 }
      );
    }

    // Check if invitation can still be declined (must be pending)
    const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
    if (!canAcceptInvitation(inv.status, expiresAt)) {
      const effectiveStatus = getEffectiveInvitationStatus(inv.status, expiresAt);
      return NextResponse.json(
        { ok: false, error: `Cannot decline invitation: ${effectiveStatus}` },
        { status: 410 }
      );
    }

    // Update invitation status to declined
    await db
      .update(invitations)
      .set({
        status: "declined",
        acceptedByUserId: user.id, // Track who declined (reusing field)
        acceptedAt: new Date(),    // Track when declined (reusing field)
      })
      .where(eq(invitations.id, inv.id));

    return NextResponse.json({
      ok: true,
      message: "Invitation declined successfully",
    });
  } catch (error) {
    console.error("Error declining invitation:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to decline invitation" },
      { status: 500 }
    );
  }
}

