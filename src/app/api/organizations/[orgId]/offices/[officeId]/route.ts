import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { branches, branchMemberships } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

// ============================================================================
// Validation Schemas
// ============================================================================

const OfficeContactSchema = z.object({
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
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
// GET /api/organizations/[orgId]/offices/[officeId]
// Get a specific office branch
// ============================================================================

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string; officeId: string }> }
) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, officeId } = await params;

  try {
    const [office] = await db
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
          eq(branches.id, officeId),
          eq(branches.orgId, orgId),
          eq(branches.type, "office")
        )
      )
      .groupBy(branches.id);

    if (!office) {
      return NextResponse.json({ ok: false, error: "Office not found" }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      office: {
        ...office,
        contact: (office.settings as any)?.contact || {},
      },
    });
  } catch (error) {
    console.error("Error fetching office:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch office" },
      { status: 500 }
    );
  }
}

// ============================================================================
// PATCH /api/organizations/[orgId]/offices/[officeId]
// Update an office branch
// ============================================================================

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string; officeId: string }> }
) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, officeId } = await params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateOfficeSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.errors[0].message },
      { status: 400 }
    );
  }

  const data = parse.data;

  try {
    // Verify office exists and is of type 'office'
    const [existing] = await db
      .select({ id: branches.id, slug: branches.slug, settings: branches.settings })
      .from(branches)
      .where(
        and(
          eq(branches.id, officeId),
          eq(branches.orgId, orgId),
          eq(branches.type, "office")
        )
      );

    if (!existing) {
      return NextResponse.json({ ok: false, error: "Office not found" }, { status: 404 });
    }

    // Build update object
    const updateData: any = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) {
      updateData.name = data.name;
      // Regenerate slug if name changed
      const baseSlug = generateSlug(data.name);
      let slug = baseSlug;
      let counter = 1;

      while (slug !== existing.slug) {
        const slugExists = await db
          .select({ id: branches.id })
          .from(branches)
          .where(
            and(
              eq(branches.orgId, orgId),
              eq(branches.slug, slug),
              sql`${branches.id} != ${officeId}`
            )
          )
          .limit(1);

        if (slugExists.length === 0) break;
        slug = `${baseSlug}-${counter}`;
        counter++;
      }
      updateData.slug = slug;
    }

    if (data.description !== undefined) {
      updateData.description = data.description;
    }

    if (data.isActive !== undefined) {
      updateData.isActive = data.isActive;
    }

    // Update contact info in settings
    if (data.contact !== undefined) {
      const currentSettings = (existing.settings as any) || {};
      updateData.settings = {
        ...currentSettings,
        contact: data.contact,
      };
    }

    // Perform update
    const [updated] = await db
      .update(branches)
      .set(updateData)
      .where(eq(branches.id, officeId))
      .returning();

    return NextResponse.json({
      ok: true,
      office: {
        ...updated,
        contact: (updated.settings as any)?.contact || {},
      },
    });
  } catch (error) {
    console.error("Error updating office:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to update office" },
      { status: 500 }
    );
  }
}

// ============================================================================
// DELETE /api/organizations/[orgId]/offices/[officeId]
// Delete an office branch
// ============================================================================

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string; officeId: string }> }
) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, officeId } = await params;

  try {
    // Verify office exists
    const [existing] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(
        and(
          eq(branches.id, officeId),
          eq(branches.orgId, orgId),
          eq(branches.type, "office")
        )
      );

    if (!existing) {
      return NextResponse.json({ ok: false, error: "Office not found" }, { status: 404 });
    }

    // Delete the office (cascade will handle member assignments)
    await db.delete(branches).where(eq(branches.id, officeId));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting office:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to delete office" },
      { status: 500 }
    );
  }
}

