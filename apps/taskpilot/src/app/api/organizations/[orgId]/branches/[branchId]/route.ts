import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, branches, branchMemberships } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ orgId: string; branchId: string }>;
};

// Schema for updating a branch
const UpdateBranchSchema = z.object({
  name: z.string().min(1, "Branch name is required").max(100, "Branch name too long").optional(),
  description: z.string().max(500, "Description too long").nullable().optional(),
  type: z.enum(["department", "office", "team", "custom"]).optional(),
  parentBranchId: z.string().uuid().nullable().optional(),
  position: z.number().int().min(0).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
});

/**
 * GET /api/organizations/[orgId]/branches/[branchId]
 * Get specific branch details (requires active membership)
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, branchId } = await context.params;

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

    // Get branch details
    const branch = await db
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
        createdByUserId: branches.createdByUserId,
        createdAt: branches.createdAt,
        updatedAt: branches.updatedAt,
      })
      .from(branches)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.orgId, orgId)
        )
      )
      .limit(1);

    if (!branch[0]) {
      return NextResponse.json(
        { ok: false, error: "Branch not found" },
        { status: 404 }
      );
    }

    // Get member count
    const memberCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(branchMemberships)
      .where(eq(branchMemberships.branchId, branchId));

    // Get child branches count
    const childCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(branches)
      .where(
        and(
          eq(branches.parentBranchId, branchId),
          eq(branches.orgId, orgId)
        )
      );

    return NextResponse.json({
      ok: true,
      branch: {
        ...branch[0],
        memberCount: memberCount[0]?.count || 0,
        childBranchCount: childCount[0]?.count || 0,
        createdAt: branch[0].createdAt?.toISOString(),
        updatedAt: branch[0].updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error fetching branch:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch branch" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/organizations/[orgId]/branches/[branchId]
 * Update branch information (admin/owner only)
 */
export async function PATCH(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, branchId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = UpdateBranchSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const updateData = parse.data;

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
        { ok: false, error: "Only admins can update branches" },
        { status: 403 }
      );
    }

    // Get the current branch
    const currentBranch = await db
      .select({
        id: branches.id,
        name: branches.name,
        parentBranchId: branches.parentBranchId,
      })
      .from(branches)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.orgId, orgId)
        )
      )
      .limit(1);

    if (!currentBranch[0]) {
      return NextResponse.json(
        { ok: false, error: "Branch not found" },
        { status: 404 }
      );
    }

    // If parentBranchId is being changed, validate it
    if (updateData.parentBranchId !== undefined) {
      // Cannot set self as parent
      if (updateData.parentBranchId === branchId) {
        return NextResponse.json(
          { ok: false, error: "A branch cannot be its own parent" },
          { status: 400 }
        );
      }

      // If setting a parent, verify it exists and belongs to this org
      if (updateData.parentBranchId) {
        const parentBranch = await db
          .select({ id: branches.id, parentBranchId: branches.parentBranchId })
          .from(branches)
          .where(
            and(
              eq(branches.id, updateData.parentBranchId),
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

        // Prevent circular references (parent cannot be a child of this branch)
        // Simple check: verify the new parent is not this branch's child
        const childBranches = await db
          .select({ id: branches.id })
          .from(branches)
          .where(
            and(
              eq(branches.parentBranchId, branchId),
              eq(branches.orgId, orgId)
            )
          );

        const childIds = new Set(childBranches.map((c) => c.id));
        if (childIds.has(updateData.parentBranchId)) {
          return NextResponse.json(
            { ok: false, error: "Cannot set a child branch as parent" },
            { status: 400 }
          );
        }
      }
    }

    // If name is being changed, check for duplicates
    const newName = updateData.name;
    const newParentId = updateData.parentBranchId !== undefined
      ? updateData.parentBranchId
      : currentBranch[0].parentBranchId;

    if (newName && newName !== currentBranch[0].name) {
      const duplicateBranch = await db
        .select({ id: branches.id })
        .from(branches)
        .where(
          and(
            eq(branches.orgId, orgId),
            eq(branches.name, newName),
            newParentId
              ? eq(branches.parentBranchId, newParentId)
              : sql`${branches.parentBranchId} IS NULL`,
            sql`${branches.id} != ${branchId}::uuid`
          )
        )
        .limit(1);

      if (duplicateBranch[0]) {
        return NextResponse.json(
          { ok: false, error: "A branch with this name already exists at this level" },
          { status: 409 }
        );
      }
    }

    // Build update object
    const updateValues: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (updateData.name !== undefined) updateValues.name = updateData.name;
    if (updateData.description !== undefined) updateValues.description = updateData.description;
    if (updateData.type !== undefined) updateValues.type = updateData.type;
    if (updateData.parentBranchId !== undefined) updateValues.parentBranchId = updateData.parentBranchId;
    if (updateData.position !== undefined) updateValues.position = updateData.position;
    if (updateData.settings !== undefined) updateValues.settings = updateData.settings;
    if (updateData.isActive !== undefined) updateValues.isActive = updateData.isActive;

    // Update the branch
    const [updatedBranch] = await db
      .update(branches)
      .set(updateValues)
      .where(eq(branches.id, branchId))
      .returning();

    // Get member count for response
    const memberCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(branchMemberships)
      .where(eq(branchMemberships.branchId, branchId));

    return NextResponse.json({
      ok: true,
      branch: {
        id: updatedBranch.id,
        name: updatedBranch.name,
        slug: updatedBranch.slug,
        description: updatedBranch.description,
        type: updatedBranch.type,
        parentBranchId: updatedBranch.parentBranchId,
        position: updatedBranch.position,
        settings: updatedBranch.settings,
        isActive: updatedBranch.isActive,
        memberCount: memberCount[0]?.count || 0,
        createdAt: updatedBranch.createdAt?.toISOString(),
        updatedAt: updatedBranch.updatedAt?.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error updating branch:", error);

    let errorMessage = "Failed to update branch";
    let statusCode = 500;

    if (error instanceof Error) {
      const errorMsg = error.message.toLowerCase();
      if (errorMsg.includes("duplicate") || errorMsg.includes("unique")) {
        errorMessage = "A branch with this name already exists";
        statusCode = 409;
      }
    }

    return NextResponse.json(
      { ok: false, error: errorMessage },
      { status: statusCode }
    );
  }
}

/**
 * DELETE /api/organizations/[orgId]/branches/[branchId]
 * Delete a branch (admin/owner only)
 */
export async function DELETE(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, branchId } = await context.params;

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
        { ok: false, error: "Only admins can delete branches" },
        { status: 403 }
      );
    }

    // Get the branch to verify it exists
    const branch = await db
      .select({
        id: branches.id,
        name: branches.name,
      })
      .from(branches)
      .where(
        and(
          eq(branches.id, branchId),
          eq(branches.orgId, orgId)
        )
      )
      .limit(1);

    if (!branch[0]) {
      return NextResponse.json(
        { ok: false, error: "Branch not found" },
        { status: 404 }
      );
    }

    // Check if branch has child branches
    const childBranches = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(branches)
      .where(eq(branches.parentBranchId, branchId));

    if ((childBranches[0]?.count || 0) > 0) {
      return NextResponse.json(
        { ok: false, error: "Cannot delete branch with child branches. Delete or reassign child branches first." },
        { status: 400 }
      );
    }

    // Get member count for info
    const memberCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(branchMemberships)
      .where(eq(branchMemberships.branchId, branchId));

    // Delete the branch (cascades to branch_memberships due to FK constraint)
    await db
      .delete(branches)
      .where(eq(branches.id, branchId));

    return NextResponse.json({
      ok: true,
      message: "Branch deleted successfully",
      deletedBranch: {
        id: branch[0].id,
        name: branch[0].name,
        memberCount: memberCount[0]?.count || 0,
      },
    });
  } catch (error) {
    console.error("Error deleting branch:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to delete branch" },
      { status: 500 }
    );
  }
}

