import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { branches, branchMemberships } from "@/db/schema";
import { eq, and, sql, desc } from "drizzle-orm";

// ============================================================================
// Validation Schemas
// ============================================================================

const OfficeContactSchema = z.object({
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
});

const CreateOfficeSchema = z.object({
  name: z.string().min(1, "Office name is required").max(100),
  description: z.string().max(500).optional(),
  contact: OfficeContactSchema.optional(),
});

const UpdateOfficeSchema = z.object({
  name: z.string().min(1, "Office name is required").max(100).optional(),
  description: z.string().max(500).optional().nullable(),
  contact: OfficeContactSchema.optional().nullable(),
  isActive: z.boolean().optional(),
});

// ============================================================================
// Helper Functions
// ============================================================================

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ============================================================================
// GET /api/organizations/[orgId]/offices
// Returns all office-type branches for the organization
// ============================================================================

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;

  try {
    // Get all office branches with member counts
    const offices = await db
      .select({
        id: branches.id,
        orgId: branches.orgId,
        name: branches.name,
        slug: branches.slug,
        description: branches.description,
        settings: branches.settings,
        position: branches.position,
        isActive: branches.isActive,
        createdByUserId: branches.createdByUserId,
        createdAt: branches.createdAt,
        updatedAt: branches.updatedAt,
        memberCount: sql<number>`count(distinct ${branchMemberships.membershipId})::int`,
      })
      .from(branches)
      .leftJoin(branchMemberships, eq(branches.id, branchMemberships.branchId))
      .where(
        and(
          eq(branches.orgId, orgId),
          eq(branches.type, "office")
        )
      )
      .groupBy(branches.id)
      .orderBy(branches.position, branches.name);

    return NextResponse.json({
      ok: true,
      offices: offices.map((office) => ({
        ...office,
        contact: (office.settings as any)?.contact || {},
      })),
    });
  } catch (error) {
    console.error("Error fetching offices:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch offices" },
      { status: 500 }
    );
  }
}

// ============================================================================
// POST /api/organizations/[orgId]/offices
// Create a new office branch
// ============================================================================

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = CreateOfficeSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0].message },
      { status: 400 }
    );
  }

  const { name, description, contact } = parse.data;

  try {
    // Generate slug
    const baseSlug = generateSlug(name);
    let slug = baseSlug;
    let counter = 1;

    // Ensure unique slug
    while (true) {
      const existing = await db
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.orgId, orgId), eq(branches.slug, slug)))
        .limit(1);

      if (existing.length === 0) break;
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    // Get max position for ordering
    const maxPositionResult = await db
      .select({ maxPos: sql<number>`coalesce(max(${branches.position}), -1)` })
      .from(branches)
      .where(and(eq(branches.orgId, orgId), eq(branches.type, "office")));

    const nextPosition = (maxPositionResult[0]?.maxPos ?? -1) + 1;

    // Create office branch
    const [office] = await db
      .insert(branches)
      .values({
        orgId,
        name,
        slug,
        description: description || null,
        type: "office",
        position: nextPosition,
        depth: 0, // Offices are top-level
        parentBranchId: null,
        path: null,
        settings: contact ? { contact } : {},
        isActive: true,
        createdByUserId: user.id,
      })
      .returning();

    return NextResponse.json({
      ok: true,
      office: {
        ...office,
        contact: (office.settings as any)?.contact || {},
        memberCount: 0,
      },
    });
  } catch (error) {
    console.error("Error creating office:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to create office" },
      { status: 500 }
    );
  }
}

