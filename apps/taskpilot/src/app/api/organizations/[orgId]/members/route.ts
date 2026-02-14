import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, profiles, branches, branchMemberships } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

/**
 * GET /api/organizations/[orgId]/members
 * List organization members (requires active membership)
 *
 * Query params:
 * - page: Page number (default: 1)
 * - perPage: Items per page (default: 50, max: 100)
 * - includeBranches: Include branch assignments (default: false)
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  // Parse query params
  const searchParams = req.nextUrl.searchParams;
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const perPage = Math.min(100, Math.max(1, parseInt(searchParams.get("perPage") || "50", 10)));
  const offset = (page - 1) * perPage;
  const includeBranches = searchParams.get("includeBranches") === "true";

  try {
    // Verify user has access to this organization
    const userMembership = await db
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

    if (!userMembership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    // Get all members with profile info
    const members = await db
      .select({
        id: memberships.id,
        userId: memberships.userId,
        role: memberships.role,
        status: memberships.status,
        createdAt: memberships.createdAt,
        email: profiles.email,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(memberships)
      .leftJoin(profiles, eq(profiles.userId, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
      .limit(perPage)
      .offset(offset);

    // Get total count for pagination
    const countResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));

    const total = countResult[0]?.count || 0;

    // Optionally fetch branch assignments for all members in one query
    let memberBranchMap = new Map<string, Array<{
      branchId: string;
      branchName: string;
      branchType: string;
      branchSlug: string;
      role: string;
      isPrimary: boolean;
    }>>();

    if (includeBranches && members.length > 0) {
      const memberIds = members.map((m) => m.id);

      const branchAssignments = await db
        .select({
          membershipId: branchMemberships.membershipId,
          branchId: branchMemberships.branchId,
          role: branchMemberships.role,
          isPrimary: branchMemberships.isPrimary,
          branchName: branches.name,
          branchType: branches.type,
          branchSlug: branches.slug,
        })
        .from(branchMemberships)
        .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
        .where(
          sql`${branchMemberships.membershipId} IN (${sql.join(memberIds.map((id) => sql`${id}::uuid`), sql`, `)})`
        );

      // Group assignments by member
      for (const assignment of branchAssignments) {
        const existing = memberBranchMap.get(assignment.membershipId) || [];
        existing.push({
          branchId: assignment.branchId,
          branchName: assignment.branchName,
          branchType: assignment.branchType,
          branchSlug: assignment.branchSlug,
          role: assignment.role,
          isPrimary: assignment.isPrimary,
        });
        memberBranchMap.set(assignment.membershipId, existing);
      }
    }

    const memberList = members.map((m) => ({
      id: m.id,
      userId: m.userId,
      email: m.email,
      displayName: m.displayName,
      avatarUrl: m.avatarUrl,
      role: m.role,
      status: m.status,
      joinedAt: m.createdAt?.toISOString(),
      ...(includeBranches && { branches: memberBranchMap.get(m.id) || [] }),
    }));

    return NextResponse.json({
      ok: true,
      members: memberList,
      currentUserRole: userMembership[0].role,
      pagination: {
        total,
        page,
        perPage,
        totalPages: Math.ceil(total / perPage),
      },
    });
  } catch (error) {
    console.error("Error fetching members:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch members" },
      { status: 500 }
    );
  }
}

