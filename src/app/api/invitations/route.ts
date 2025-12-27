import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { organizations, invitations, profiles } from "@/db/schema";
import { eq, and, or } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { getEffectiveInvitationStatus } from "@/lib/invitation-tokens";

/**
 * GET /api/invitations
 * List all invitations for the current user (by their email)
 * Returns pending invitations the user can accept/decline
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Get user's email from profile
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

    // Get optional status filter
    const url = new URL(req.url);
    const statusFilter = url.searchParams.get("status");
    const includeAll = url.searchParams.get("all") === "true";

    // Get invitations for this email
    let whereClause = includeAll
      ? eq(invitations.email, userEmail)
      : and(
          eq(invitations.email, userEmail),
          or(
            eq(invitations.status, "pending"),
            statusFilter ? eq(invitations.status, statusFilter as typeof invitations.status.enumValues[number]) : undefined
          )
        );

    const userInvitations = await db
      .select({
        id: invitations.id,
        orgId: invitations.orgId,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(whereClause)
      .orderBy(invitations.createdAt);

    // Get organization details for each invitation
    const orgIds = [...new Set(userInvitations.map((i) => i.orgId))];
    const orgs = orgIds.length > 0
      ? await db
          .select({
            id: organizations.id,
            name: organizations.name,
            logoUrl: organizations.logoUrl,
          })
          .from(organizations)
          .where(
            or(...orgIds.map((id) => eq(organizations.id, id)))
          )
      : [];

    const orgMap = new Map(orgs.map((o) => [o.id, o]));

    return NextResponse.json({
      ok: true,
      invitations: userInvitations.map((inv) => {
        const org = orgMap.get(inv.orgId);
        const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
        
        return {
          id: inv.id,
          email: inv.email,
          role: inv.role,
          status: getEffectiveInvitationStatus(inv.status, expiresAt),
          expiresAt: inv.expiresAt?.toISOString(),
          createdAt: inv.createdAt?.toISOString(),
          organization: org ? {
            id: org.id,
            name: org.name,
            logoUrl: org.logoUrl,
          } : null,
        };
      }),
    });
  } catch (error) {
    console.error("Error fetching user invitations:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitations" },
      { status: 500 }
    );
  }
}

