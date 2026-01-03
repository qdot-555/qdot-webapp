import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, invitations } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canRevokeInvitation } from "@/lib/invitation-tokens";

type RouteContext = {
  params: Promise<{ orgId: string; invitationId: string }>;
};

/**
 * GET /api/organizations/[orgId]/invitations/[invitationId]
 * Get a specific invitation details (admin/owner only)
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, invitationId } = await context.params;

  try {
    // Check user has admin access to this organization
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

    const userRole = membership[0].role;
    if (userRole !== "owner" && userRole !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Only admins can view invitation details" },
        { status: 403 }
      );
    }

    // Get invitation
    const invitation = await db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, orgId)
        )
      )
      .limit(1);

    if (!invitation[0]) {
      return NextResponse.json(
        { ok: false, error: "Invitation not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      invitation: {
        id: invitation[0].id,
        email: invitation[0].email,
        role: invitation[0].role,
        status: invitation[0].status,
        expiresAt: invitation[0].expiresAt?.toISOString(),
        createdAt: invitation[0].createdAt?.toISOString(),
        acceptedAt: invitation[0].acceptedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error fetching invitation:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitation" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/organizations/[orgId]/invitations/[invitationId]
 * Revoke/cancel an invitation (admin/owner only)
 */
export async function DELETE(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, invitationId } = await context.params;

  try {
    // Check user has admin access to this organization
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

    const userRole = membership[0].role;
    if (userRole !== "owner" && userRole !== "admin") {
      return NextResponse.json(
        { ok: false, error: "Only admins can revoke invitations" },
        { status: 403 }
      );
    }

    // Get the invitation to check its status
    const invitation = await db
      .select({ status: invitations.status })
      .from(invitations)
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.orgId, orgId)
        )
      )
      .limit(1);

    if (!invitation[0]) {
      return NextResponse.json(
        { ok: false, error: "Invitation not found" },
        { status: 404 }
      );
    }

    // Check if invitation can be revoked
    if (!canRevokeInvitation(invitation[0].status)) {
      return NextResponse.json(
        { ok: false, error: `Cannot revoke invitation with status: ${invitation[0].status}` },
        { status: 400 }
      );
    }

    // Update invitation status to revoked
    await db
      .update(invitations)
      .set({ status: "revoked" })
      .where(eq(invitations.id, invitationId));

    return NextResponse.json({
      ok: true,
      message: "Invitation revoked successfully",
    });
  } catch (error) {
    console.error("Error revoking invitation:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to revoke invitation" },
      { status: 500 }
    );
  }
}

