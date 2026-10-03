import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { organizations, invitations, profiles, invitationBranches, branches, memberships } from "@/db/schema";
import { eq, and, or, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import {
  getEffectiveInvitationStatus,
  generateInvitationUrl,
} from "@/lib/invitation-tokens";

/**
 * GET /api/invitations
 * List invitations for the current user (by their email).
 * Returns pending invitations the user can accept/decline, including tokens
 * so they can open the invite landing page without the email link.
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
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

    const url = new URL(req.url);
    const statusFilter = url.searchParams.get("status");
    const includeAll = url.searchParams.get("all") === "true";

    const whereClause = includeAll
      ? eq(invitations.email, userEmail)
      : and(
          eq(invitations.email, userEmail),
          or(
            eq(invitations.status, "pending"),
            statusFilter
              ? eq(
                  invitations.status,
                  statusFilter as (typeof invitations.status.enumValues)[number]
                )
              : undefined
          )
        );

    const userInvitations = await db
      .select({
        id: invitations.id,
        orgId: invitations.orgId,
        email: invitations.email,
        role: invitations.role,
        status: invitations.status,
        token: invitations.token,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(whereClause)
      .orderBy(invitations.createdAt);

    const orgIds = [...new Set(userInvitations.map((i) => i.orgId))];
    const orgs =
      orgIds.length > 0
        ? await db
            .select({
              id: organizations.id,
              name: organizations.name,
              logoUrl: organizations.logoUrl,
              slug: organizations.slug,
              orgIdentifier: organizations.orgIdentifier,
            })
            .from(organizations)
            .where(or(...orgIds.map((id) => eq(organizations.id, id))))
        : [];

    const orgMap = new Map(orgs.map((o) => [o.id, o]));

    const invitationIds = userInvitations.map((inv) => inv.id);
    const branchAssignmentsMap = new Map<
      string,
      Array<{ id: string; name: string; type: string; role: string; isPrimary: boolean }>
    >();

    if (invitationIds.length > 0) {
      const branchAssignments = await db
        .select({
          invitationId: invitationBranches.invitationId,
          branchId: invitationBranches.branchId,
          branchRole: invitationBranches.branchRole,
          isPrimary: invitationBranches.isPrimary,
          branchName: branches.name,
          branchType: branches.type,
        })
        .from(invitationBranches)
        .innerJoin(branches, eq(branches.id, invitationBranches.branchId))
        .where(
          sql`${invitationBranches.invitationId} IN (${sql.join(
            invitationIds.map((id) => sql`${id}::uuid`),
            sql`, `
          )})`
        );

      for (const assignment of branchAssignments) {
        const existing = branchAssignmentsMap.get(assignment.invitationId) || [];
        existing.push({
          id: assignment.branchId,
          name: assignment.branchName,
          type: assignment.branchType,
          role: assignment.branchRole,
          isPrimary: assignment.isPrimary,
        });
        branchAssignmentsMap.set(assignment.invitationId, existing);
      }
    }

    const userMemberships = await db
      .select({ orgId: memberships.orgId })
      .from(memberships)
      .where(
        and(
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      );
    const activeOrgIds = new Set(userMemberships.map((m) => m.orgId));

    // Auto-update any lingering pending invitations for orgs where user is already an active member
    const acceptedInvIds = userInvitations
      .filter((inv) => activeOrgIds.has(inv.orgId) && inv.status === "pending")
      .map((inv) => inv.id);

    if (acceptedInvIds.length > 0) {
      await db
        .update(invitations)
        .set({
          status: "accepted",
          acceptedByUserId: user.id,
          acceptedAt: new Date(),
          archivedAt: new Date(),
        })
        .where(
          sql`${invitations.id} IN (${sql.join(
            acceptedInvIds.map((id) => sql`${id}::uuid`),
            sql`, `
          )})`
        );
    }

    const mapped = userInvitations.map((inv) => {
      const isAlreadyMember = activeOrgIds.has(inv.orgId);
      const org = orgMap.get(inv.orgId);
      const expiresAt = inv.expiresAt ? new Date(inv.expiresAt) : new Date();
      const rawStatus = isAlreadyMember ? "accepted" : inv.status;
      const status = isAlreadyMember
        ? "accepted"
        : getEffectiveInvitationStatus(rawStatus, expiresAt);

      return {
        id: inv.id,
        email: inv.email,
        role: inv.role,
        status,
        token: inv.token,
        invitationUrl: generateInvitationUrl(inv.token),
        expiresAt: inv.expiresAt?.toISOString(),
        createdAt: inv.createdAt?.toISOString(),
        organization: org
          ? {
              id: org.id,
              name: org.name,
              logoUrl: org.logoUrl,
              slug: org.slug,
              orgIdentifier: org.orgIdentifier,
            }
          : null,
        branches: branchAssignmentsMap.get(inv.id) || [],
      };
    });

    // Default list: only effectively pending (exclude expired pending rows and already-member orgs)
    const invitationsList = includeAll
      ? mapped
      : mapped.filter((inv) => inv.status === "pending");

    return NextResponse.json({
      ok: true,
      invitations: invitationsList,
    });
  } catch (error) {
    console.error("Error fetching user invitations:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch invitations" },
      { status: 500 }
    );
  }
}
