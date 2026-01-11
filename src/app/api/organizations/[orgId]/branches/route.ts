import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, branches, branchMemberships, organizations } from "@/db/schema";
import { eq, and, sql, desc, asc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

// Schema for creating a branch
const CreateBranchSchema = z.object({
  name: z.string().min(1, "Branch name is required").max(100, "Branch name too long"),
  description: z.string().max(500, "Description too long").optional(),
  type: z.enum(["department", "office", "team", "custom"]).default("team"),
  parentBranchId: z.string().uuid().optional().nullable(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

// Generate slug from name
function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .substring(0, 50);
}

// Generate unique slug
async function generateUniqueSlug(orgId: string, baseName: string): Promise<string> {
  const baseSlug = generateSlug(baseName);
  
  // Check if base slug exists
  const existing = await db
    .select({ slug: branches.slug })
    .from(branches)
    .where(
      and(
        eq(branches.orgId, orgId),
        sql`${branches.slug} LIKE ${baseSlug + '%'}`
      )
    );
  
  if (existing.length === 0) {
    return baseSlug;
  }
  
  const existingSlugs = new Set(existing.map((b) => b.slug));
  
  if (!existingSlugs.has(baseSlug)) {
    return baseSlug;
  }
  
  // Find next available number
  let counter = 1;
  while (existingSlugs.has(`${baseSlug}-${counter}`)) {
    counter++;
  }
  
  return `${baseSlug}-${counter}`;
}

/**
 * GET /api/organizations/[orgId]/branches
 * List all branches for an organization (requires active membership)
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
  const includeInactive = searchParams.get("includeInactive") === "true";
  const type = searchParams.get("type");
  const parentId = searchParams.get("parentId");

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

    // Build dynamic query conditions
    const conditions = [eq(branches.orgId, orgId)];
    
    if (!includeInactive) {
      conditions.push(eq(branches.isActive, true));
    }
    
    if (type && ["department", "office", "team", "custom"].includes(type)) {
      conditions.push(eq(branches.type, type as "department" | "office" | "team" | "custom"));
    }
    
    if (parentId === "null") {
      conditions.push(sql`${branches.parentBranchId} IS NULL`);
    } else if (parentId) {
      conditions.push(eq(branches.parentBranchId, parentId));
    }

    // Get branches with member count
    const branchList = await db
      .select({
        id: branches.id,
        name: branches.name,
        slug: branches.slug,
        description: branches.description,
        type: branches.type,
        parentBranchId: branches.parentBranchId,
        position: branches.position,
        settings: branches.settings,
        isActive: branches.isActive,
        createdAt: branches.createdAt,
        updatedAt: branches.updatedAt,
      })
      .from(branches)
      .where(and(...conditions))
      .orderBy(asc(branches.position), asc(branches.name));

    // Get member counts for each branch
    const branchIds = branchList.map((b) => b.id);
    let memberCounts: Map<string, number> = new Map();
    
    if (branchIds.length > 0) {
      const counts = await db
        .select({
          branchId: branchMemberships.branchId,
          count: sql<number>`count(*)::int`,
        })
        .from(branchMemberships)
        .where(sql`${branchMemberships.branchId} IN (${sql.join(branchIds.map((id) => sql`${id}::uuid`), sql`, `)})`)
        .groupBy(branchMemberships.branchId);
      
      memberCounts = new Map(counts.map((c) => [c.branchId, c.count]));
    }

    return NextResponse.json({
      ok: true,
      branches: branchList.map((branch) => ({
        ...branch,
        memberCount: memberCounts.get(branch.id) || 0,
        createdAt: branch.createdAt?.toISOString(),
        updatedAt: branch.updatedAt?.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error fetching branches:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch branches" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/organizations/[orgId]/branches
 * Create a new branch (admin/owner only)
 */
export async function POST(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateBranchSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { name, description, type, parentBranchId, settings } = parse.data;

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
        { ok: false, error: "Only admins can create branches" },
        { status: 403 }
      );
    }

    // If parentBranchId is provided, verify it exists and belongs to this org
    if (parentBranchId) {
      const parentBranch = await db
        .select({ id: branches.id })
        .from(branches)
        .where(
          and(
            eq(branches.id, parentBranchId),
            eq(branches.orgId, orgId)
          )
        )
        .limit(1);

      if (!parentBranch[0]) {
        return NextResponse.json(
          { ok: false, error: "Parent branch not found" },
          { status: 400 }
        );
      }
    }

    // Check for duplicate name within same parent
    const existingBranch = await db
      .select({ id: branches.id })
      .from(branches)
      .where(
        and(
          eq(branches.orgId, orgId),
          eq(branches.name, name),
          parentBranchId
            ? eq(branches.parentBranchId, parentBranchId)
            : sql`${branches.parentBranchId} IS NULL`
        )
      )
      .limit(1);

    if (existingBranch[0]) {
      return NextResponse.json(
        { ok: false, error: "A branch with this name already exists at this level" },
        { status: 409 }
      );
    }

    // Generate unique slug
    const slug = await generateUniqueSlug(orgId, name);

    // Get max position for ordering
    const maxPosResult = await db
      .select({ maxPos: sql<number>`COALESCE(MAX(${branches.position}), -1)` })
      .from(branches)
      .where(
        and(
          eq(branches.orgId, orgId),
          parentBranchId
            ? eq(branches.parentBranchId, parentBranchId)
            : sql`${branches.parentBranchId} IS NULL`
        )
      );

    const position = (maxPosResult[0]?.maxPos ?? -1) + 1;

    // Create the branch
    const [newBranch] = await db
      .insert(branches)
      .values({
        orgId,
        parentBranchId: parentBranchId || null,
        name,
        slug,
        description: description || null,
        type,
        position,
        settings: settings || {},
        isActive: true,
        createdByUserId: user.id,
      })
      .returning();

    // Update organization setup tracking - mark hasCreatedBranches as true
    await db
      .update(organizations)
      .set({
        hasCreatedBranches: true,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId));

    return NextResponse.json({
      ok: true,
      branch: {
        id: newBranch.id,
        name: newBranch.name,
        slug: newBranch.slug,
        description: newBranch.description,
        type: newBranch.type,
        parentBranchId: newBranch.parentBranchId,
        position: newBranch.position,
        settings: newBranch.settings,
        isActive: newBranch.isActive,
        memberCount: 0,
        createdAt: newBranch.createdAt?.toISOString(),
        updatedAt: newBranch.updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error creating branch:", error);

    let errorMessage = "Failed to create branch";
    let statusCode = 500;

    if (error instanceof Error) {
      const errorMsg = error.message.toLowerCase();
      if (errorMsg.includes("duplicate") || errorMsg.includes("unique")) {
        errorMessage = "A branch with this name or slug already exists";
        statusCode = 409;
      }
    }

    return NextResponse.json(
      { ok: false, error: errorMessage },
      { status: statusCode }
    );
  }
}

