import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { workspaces, memberships, profiles, organizations, branches, boards, taskDelegations, orgDelegationLinks } from "@/db/schema";
import { eq, and, or, inArray, sql } from "drizzle-orm";
import { getServerUser, getUserContext } from "@/lib/auth";
import { standardBoardCondition } from "@/lib/boards/board-kind";

// ============================================================================
// Types
// ============================================================================

/**
 * Organization statistics (only available for owner/admin users)
 */
interface OrganizationStats {
  memberCount: number;
  branchCount: number;
  boardCount: number;
}

// Schema for creating personal workspace
const CreateWorkspaceSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  slug: z.string().min(2).max(50).optional(),
});

/**
 * GET /api/workspaces
 * List all workspaces the authenticated user has access to
 */
export async function GET() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Get user's profile to check active workspace
    const userProfile = await db
      .select({ activeWorkspaceId: profiles.activeWorkspaceId })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);

    const activeWorkspaceId = userProfile[0]?.activeWorkspaceId;

    // Get personal workspaces owned by user
    const personalWorkspaces = await db
      .select({
        id: workspaces.id,
        type: workspaces.type,
        name: workspaces.name,
        slug: workspaces.slug,
        iconUrl: workspaces.iconUrl,
        createdAt: workspaces.createdAt,
      })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.type, "personal"),
          eq(workspaces.ownerUserId, user.id)
        )
      );

    // Get organization workspaces via active memberships
    const rawOrgWorkspaces = await db
      .select({
        id: workspaces.id,
        type: workspaces.type,
        name: workspaces.name,
        slug: workspaces.slug,
        iconUrl: workspaces.iconUrl,
        createdAt: workspaces.createdAt,
        role: memberships.role,
        orgId: organizations.id,
        orgName: organizations.name,
        orgCode: organizations.organizationCode,
        orgIdentifier: organizations.orgIdentifier,
        orgLogo: organizations.logoUrl,
        invitedByUserId: memberships.invitedByUserId,
      })
      .from(workspaces)
      .innerJoin(organizations, eq(workspaces.orgId, organizations.id))
      .innerJoin(memberships, eq(memberships.orgId, organizations.id))
      .where(
        and(
          eq(workspaces.type, "organization"),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      );

    const orgWorkspaces = rawOrgWorkspaces;
    const userOrgIds = orgWorkspaces.map((w) => w.orgId);

    // Phase 6N-2A: Delegated tasks are accessed via "Delegated to Us" scoped projection;
    // foreign collaborator workspaces are not synthesized in the workspace switcher.
    const collaboratorWorkspaces: Array<{
      id: string;
      type: "organization";
      name: string;
      slug: string | null;
      iconUrl: string | null;
      createdAt: Date | null;
      role: "collaborator";
      orgId: string;
      orgName: string;
      orgCode: string;
      orgIdentifier: string | null;
      orgLogo: string | null;
    }> = [];

    // =========================================================================
    // Fetch Organization Statistics (only for owner/admin users)
    // =========================================================================

    // Get org IDs where user has owner or admin role
    const adminOrgIds = orgWorkspaces
      .filter((w) => w.role === "owner" || w.role === "admin")
      .map((w) => w.orgId);

    // Fetch statistics for organizations where user is owner/admin
    const orgStatsMap = new Map<string, OrganizationStats>();

    if (adminOrgIds.length > 0) {
      // Fetch member counts for each org
      const memberCounts = await db
        .select({
          orgId: memberships.orgId,
          count: sql<number>`count(*)::int`,
        })
        .from(memberships)
        .where(
          and(
            sql`${memberships.orgId} IN (${sql.join(adminOrgIds.map((id) => sql`${id}::uuid`), sql`, `)})`,
            eq(memberships.status, "active")
          )
        )
        .groupBy(memberships.orgId);

      // Fetch branch counts for each org
      const branchCounts = await db
        .select({
          orgId: branches.orgId,
          count: sql<number>`count(*)::int`,
        })
        .from(branches)
        .where(
          and(
            sql`${branches.orgId} IN (${sql.join(adminOrgIds.map((id) => sql`${id}::uuid`), sql`, `)})`,
            eq(branches.isActive, true)
          )
        )
        .groupBy(branches.orgId);

      // Fetch board counts for each org
      const boardCounts = await db
        .select({
          orgId: boards.orgId,
          count: sql<number>`count(*)::int`,
        })
        .from(boards)
        .where(
          and(
            sql`${boards.orgId} IN (${sql.join(adminOrgIds.map((id) => sql`${id}::uuid`), sql`, `)})`,
            standardBoardCondition()
          )
        )
        .groupBy(boards.orgId);

      // Build stats map
      for (const orgId of adminOrgIds) {
        orgStatsMap.set(orgId, {
          memberCount: memberCounts.find((c) => c.orgId === orgId)?.count || 0,
          branchCount: branchCounts.find((c) => c.orgId === orgId)?.count || 0,
          boardCount: boardCounts.find((c) => c.orgId === orgId)?.count || 0,
        });
      }
    }

    // Format response
    const workspaceList = [
      ...personalWorkspaces.map((w) => ({
        id: w.id,
        type: w.type,
        name: w.name,
        slug: w.slug,
        iconUrl: w.iconUrl,
        role: "owner" as const,
        orgId: undefined as string | undefined,
        organization: undefined,
        stats: undefined as OrganizationStats | undefined,
        isActive: w.id === activeWorkspaceId,
        createdAt: w.createdAt?.toISOString(),
      })),
      ...orgWorkspaces.map((w) => ({
        id: w.id,
        type: w.type,
        name: w.name,
        slug: w.slug,
        iconUrl: w.iconUrl,
        role: w.role,
        orgId: w.orgId,
        orgIdentifier: w.orgIdentifier,
        deepLink: `/org/${w.orgIdentifier}`,
        organization: {
          id: w.orgId,
          name: w.orgName,
          organizationCode: w.orgCode,
          orgIdentifier: w.orgIdentifier,
          logoUrl: w.orgLogo,
        },
        // Include stats only for owner/admin users
        stats: orgStatsMap.get(w.orgId),
        isActive: w.id === activeWorkspaceId,
        createdAt: w.createdAt?.toISOString(),
      })),
      ...collaboratorWorkspaces.map((w) => ({
        id: w.id,
        type: w.type,
        name: w.name,
        slug: w.slug,
        iconUrl: w.iconUrl,
        role: "collaborator" as const,
        orgId: w.orgId,
        orgIdentifier: w.orgIdentifier,
        deepLink: undefined,
        organization: {
          id: w.orgId,
          name: w.orgName,
          organizationCode: w.orgCode,
          orgIdentifier: w.orgIdentifier,
          logoUrl: w.orgLogo,
        },
        stats: undefined as OrganizationStats | undefined,
        isActive: w.id === activeWorkspaceId,
        createdAt: w.createdAt?.toISOString(),
      })),
    ];

    // Determine current active workspace ID
    // If user has no active workspace set or their active workspace was an upstream delegated one,
    // default to the first available workspace in the filtered list
    let currentActiveWorkspaceId = activeWorkspaceId;
    if (
      (!currentActiveWorkspaceId ||
        !workspaceList.some((w) => w.id === currentActiveWorkspaceId)) &&
      workspaceList.length > 0
    ) {
      const personalWs = workspaceList.find((w) => w.type === "personal");
      currentActiveWorkspaceId = personalWs?.id || workspaceList[0].id;
    }

    return NextResponse.json({
      ok: true,
      workspaces: workspaceList,
      activeWorkspaceId: currentActiveWorkspaceId,
    });
  } catch (error) {
    console.error("Error fetching workspaces:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch workspaces" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/workspaces
 * Create a personal workspace (only for signup flow - 1 per user)
 */
export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateWorkspaceSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { name, slug } = parse.data;

  try {
    // Check if user already has a personal workspace
    const existing = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(
        and(
          eq(workspaces.type, "personal"),
          eq(workspaces.ownerUserId, user.id)
        )
      )
      .limit(1);

    if (existing[0]) {
      return NextResponse.json(
        { ok: false, error: "Personal workspace already exists" },
        { status: 409 }
      );
    }

    // Generate slug if not provided
    const workspaceSlug = slug || `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;

    // Create personal workspace
    const [newWorkspace] = await db
      .insert(workspaces)
      .values({
        type: "personal",
        ownerUserId: user.id,
        name,
        slug: workspaceSlug,
      })
      .returning();

    return NextResponse.json({
      ok: true,
      workspace: {
        id: newWorkspace.id,
        type: newWorkspace.type,
        name: newWorkspace.name,
        slug: newWorkspace.slug,
        role: "owner",
        createdAt: newWorkspace.createdAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error creating workspace:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to create workspace" },
      { status: 500 }
    );
  }
}

