import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, branches, branchMemberships } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ orgId: string; memberId: string }>;
};

// Schema for adding branch assignments
const AddBranchAssignmentsSchema = z.object({
  branches: z.array(z.object({
    branchId: z.string().uuid(),
    role: z.enum(["branch_admin", "branch_member"]).default("branch_member"),
    isPrimary: z.boolean().default(false),
  })).min(1, "At least one branch is required"),
});

// Schema for updating a single branch assignment
const UpdateBranchAssignmentSchema = z.object({
  role: z.enum(["branch_admin", "branch_member"]).optional(),
  isPrimary: z.boolean().optional(),
});

/**
 * GET /api/organizations/[orgId]/members/[memberId]/branches
 * Get all branch assignments for a member
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  try {
    // Verify requesting user has access to this org
    const requestingMembership = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id)))
      .limit(1);

    if (requestingMembership.length === 0) {
      return NextResponse.json({ ok: false, error: "Not a member of this organization" }, { status: 403 });
    }

    // Get the target member
    const targetMember = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.id, memberId)))
      .limit(1);

    if (targetMember.length === 0) {
      return NextResponse.json({ ok: false, error: "Member not found" }, { status: 404 });
    }

    // Get branch assignments with branch details
    const assignments = await db
      .select({
        id: branchMemberships.id,
        branchId: branchMemberships.branchId,
        role: branchMemberships.role,
        isPrimary: branchMemberships.isPrimary,
        assignedAt: branchMemberships.assignedAt,
        branchName: branches.name,
        branchType: branches.type,
        branchSlug: branches.slug,
      })
      .from(branchMemberships)
      .innerJoin(branches, eq(branches.id, branchMemberships.branchId))
      .where(eq(branchMemberships.membershipId, memberId));

    return NextResponse.json({
      ok: true,
      branches: assignments.map(a => ({
        id: a.id,
        branchId: a.branchId,
        branchName: a.branchName,
        branchType: a.branchType,
        branchSlug: a.branchSlug,
        role: a.role,
        isPrimary: a.isPrimary,
        assignedAt: a.assignedAt?.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error fetching member branches:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch branches" }, { status: 500 });
  }
}

/**
 * POST /api/organizations/[orgId]/members/[memberId]/branches
 * Add branch assignments to a member (admin/owner only)
 */
export async function POST(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = AddBranchAssignmentsSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  try {
    // Verify requesting user is admin/owner
    const requestingMembership = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id)))
      .limit(1);

    if (requestingMembership.length === 0) {
      return NextResponse.json({ ok: false, error: "Not a member of this organization" }, { status: 403 });
    }

    const userRole = requestingMembership[0].role;
    if (userRole !== "owner" && userRole !== "admin") {
      return NextResponse.json({ ok: false, error: "Only admins can manage branch assignments" }, { status: 403 });
    }

    // Verify target member exists in org
    const targetMember = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.id, memberId)))
      .limit(1);

    if (targetMember.length === 0) {
      return NextResponse.json({ ok: false, error: "Member not found" }, { status: 404 });
    }

    const { branches: branchAssignments } = parse.data;
    const branchIds = branchAssignments.map(b => b.branchId);

    // Verify all branches exist and belong to this org
    const existingBranches = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.orgId, orgId), inArray(branches.id, branchIds)));

    if (existingBranches.length !== branchIds.length) {
      return NextResponse.json({ ok: false, error: "One or more branches not found" }, { status: 400 });
    }

    // Check for existing assignments
    const existingAssignments = await db
      .select({ branchId: branchMemberships.branchId })
      .from(branchMemberships)
      .where(and(
        eq(branchMemberships.membershipId, memberId),
        inArray(branchMemberships.branchId, branchIds)
      ));

    const existingBranchIds = new Set(existingAssignments.map(a => a.branchId));
    const newAssignments = branchAssignments.filter(b => !existingBranchIds.has(b.branchId));

    if (newAssignments.length === 0) {
      return NextResponse.json({ ok: false, error: "All branches already assigned" }, { status: 400 });
    }

    // Handle primary branch logic
    const hasPrimaryInNew = newAssignments.some(b => b.isPrimary);
    if (hasPrimaryInNew) {
      // Clear existing primary if setting a new one
      await db
        .update(branchMemberships)
        .set({ isPrimary: false })
        .where(and(
          eq(branchMemberships.membershipId, memberId),
          eq(branchMemberships.isPrimary, true)
        ));
    }

    // Insert new assignments
    const inserted = await db
      .insert(branchMemberships)
      .values(newAssignments.map(b => ({
        branchId: b.branchId,
        membershipId: memberId,
        role: b.role,
        isPrimary: b.isPrimary,
        assignedByUserId: user.id,
      })))
      .returning();

    return NextResponse.json({
      ok: true,
      added: inserted.length,
      branches: inserted.map(i => ({
        id: i.id,
        branchId: i.branchId,
        role: i.role,
        isPrimary: i.isPrimary,
      })),
    });
  } catch (error) {
    console.error("Error adding branch assignments:", error);
    return NextResponse.json({ ok: false, error: "Failed to add branch assignments" }, { status: 500 });
  }
}

/**
 * PUT /api/organizations/[orgId]/members/[memberId]/branches
 * Replace all branch assignments for a member (admin/owner only)
 */
export async function PUT(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  // Allow empty array to remove all assignments
  const schema = z.object({
    branches: z.array(z.object({
      branchId: z.string().uuid(),
      role: z.enum(["branch_admin", "branch_member"]).default("branch_member"),
      isPrimary: z.boolean().default(false),
    })),
  });

  const parse = schema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  try {
    // Verify requesting user is admin/owner
    const requestingMembership = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id)))
      .limit(1);

    if (requestingMembership.length === 0) {
      return NextResponse.json({ ok: false, error: "Not a member of this organization" }, { status: 403 });
    }

    const userRole = requestingMembership[0].role;
    if (userRole !== "owner" && userRole !== "admin") {
      return NextResponse.json({ ok: false, error: "Only admins can manage branch assignments" }, { status: 403 });
    }

    // Verify target member exists
    const targetMember = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.id, memberId)))
      .limit(1);

    if (targetMember.length === 0) {
      return NextResponse.json({ ok: false, error: "Member not found" }, { status: 404 });
    }

    const { branches: branchAssignments } = parse.data;

    // If assigning branches, validate they exist
    if (branchAssignments.length > 0) {
      const branchIds = branchAssignments.map(b => b.branchId);
      const existingBranches = await db
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.orgId, orgId), inArray(branches.id, branchIds)));

      if (existingBranches.length !== branchIds.length) {
        return NextResponse.json({ ok: false, error: "One or more branches not found" }, { status: 400 });
      }

      // Ensure exactly one primary if any branches assigned
      const primaryCount = branchAssignments.filter(b => b.isPrimary).length;
      if (primaryCount === 0) {
        branchAssignments[0].isPrimary = true;
      } else if (primaryCount > 1) {
        return NextResponse.json({ ok: false, error: "Only one branch can be primary" }, { status: 400 });
      }
    }

    // Delete existing and insert new in transaction
    await db.transaction(async (tx) => {
      // Remove all existing assignments
      await tx
        .delete(branchMemberships)
        .where(eq(branchMemberships.membershipId, memberId));

      // Insert new assignments if any
      if (branchAssignments.length > 0) {
        await tx
          .insert(branchMemberships)
          .values(branchAssignments.map(b => ({
            branchId: b.branchId,
            membershipId: memberId,
            role: b.role,
            isPrimary: b.isPrimary,
            assignedByUserId: user.id,
          })));
      }
    });

    return NextResponse.json({
      ok: true,
      message: branchAssignments.length > 0
        ? `Updated to ${branchAssignments.length} branch(es)`
        : "All branch assignments removed",
    });
  } catch (error) {
    console.error("Error updating branch assignments:", error);
    return NextResponse.json({ ok: false, error: "Failed to update branch assignments" }, { status: 500 });
  }
}

/**
 * DELETE /api/organizations/[orgId]/members/[memberId]/branches
 * Remove specific branch assignment(s) from a member
 * Query param: branchId (required) - can be single or comma-separated
 */
export async function DELETE(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId, memberId } = await context.params;
  const branchIdParam = req.nextUrl.searchParams.get("branchId");

  if (!branchIdParam) {
    return NextResponse.json({ ok: false, error: "branchId parameter required" }, { status: 400 });
  }

  const branchIds = branchIdParam.split(",").map(id => id.trim()).filter(Boolean);
  if (branchIds.length === 0) {
    return NextResponse.json({ ok: false, error: "At least one branchId required" }, { status: 400 });
  }

  try {
    // Verify requesting user is admin/owner
    const requestingMembership = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, user.id)))
      .limit(1);

    if (requestingMembership.length === 0) {
      return NextResponse.json({ ok: false, error: "Not a member of this organization" }, { status: 403 });
    }

    const userRole = requestingMembership[0].role;
    if (userRole !== "owner" && userRole !== "admin") {
      return NextResponse.json({ ok: false, error: "Only admins can manage branch assignments" }, { status: 403 });
    }

    // Verify target member exists
    const targetMember = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.orgId, orgId), eq(memberships.id, memberId)))
      .limit(1);

    if (targetMember.length === 0) {
      return NextResponse.json({ ok: false, error: "Member not found" }, { status: 404 });
    }

    // Get assignments to delete (including primary status check)
    const assignmentsToDelete = await db
      .select()
      .from(branchMemberships)
      .where(and(
        eq(branchMemberships.membershipId, memberId),
        inArray(branchMemberships.branchId, branchIds)
      ));

    if (assignmentsToDelete.length === 0) {
      return NextResponse.json({ ok: false, error: "No matching branch assignments found" }, { status: 404 });
    }

    const deletingPrimary = assignmentsToDelete.some(a => a.isPrimary);

    // Delete the assignments
    await db
      .delete(branchMemberships)
      .where(and(
        eq(branchMemberships.membershipId, memberId),
        inArray(branchMemberships.branchId, branchIds)
      ));

    // If we deleted the primary, set a new primary
    if (deletingPrimary) {
      const remainingAssignments = await db
        .select()
        .from(branchMemberships)
        .where(eq(branchMemberships.membershipId, memberId))
        .limit(1);

      if (remainingAssignments.length > 0) {
        await db
          .update(branchMemberships)
          .set({ isPrimary: true })
          .where(eq(branchMemberships.id, remainingAssignments[0].id));
      }
    }

    return NextResponse.json({
      ok: true,
      deleted: assignmentsToDelete.length,
    });
  } catch (error) {
    console.error("Error deleting branch assignments:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete branch assignments" }, { status: 500 });
  }
}

