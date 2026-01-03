import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { memberships, branchMemberships, branches } from "@/db/schema";
import { eq, and, inArray, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { z } from "zod";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

// ============================================================================
// Validation Schemas
// ============================================================================

const bulkAssignSchema = z.object({
  action: z.literal("assign"),
  memberIds: z.array(z.string().uuid()).min(1).max(100),
  branchId: z.string().uuid(),
  role: z.enum(["branch_admin", "branch_member"]).default("branch_member"),
});

const bulkUnassignSchema = z.object({
  action: z.literal("unassign"),
  memberIds: z.array(z.string().uuid()).min(1).max(100),
  branchId: z.string().uuid(),
});

const bulkUpdateRoleSchema = z.object({
  action: z.literal("update_role"),
  memberIds: z.array(z.string().uuid()).min(1).max(100),
  branchId: z.string().uuid(),
  role: z.enum(["branch_admin", "branch_member"]),
});

const bulkTransferSchema = z.object({
  action: z.literal("transfer"),
  memberIds: z.array(z.string().uuid()).min(1).max(100),
  fromBranchId: z.string().uuid(),
  toBranchId: z.string().uuid(),
  role: z.enum(["branch_admin", "branch_member"]).optional(),
});

const bulkOperationSchema = z.discriminatedUnion("action", [
  bulkAssignSchema,
  bulkUnassignSchema,
  bulkUpdateRoleSchema,
  bulkTransferSchema,
]);

// ============================================================================
// Helper Functions
// ============================================================================

async function verifyAdminAccess(orgId: string, userId: string): Promise<boolean> {
  const membership = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);

  return membership[0]?.role === "owner" || membership[0]?.role === "admin";
}

async function verifyBranchExists(branchId: string, orgId: string): Promise<boolean> {
  const branch = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), eq(branches.orgId, orgId)))
    .limit(1);

  return !!branch[0];
}

async function verifyMembersExist(memberIds: string[], orgId: string): Promise<string[]> {
  const existingMembers = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.status, "active"),
        inArray(memberships.id, memberIds)
      )
    );

  return existingMembers.map((m) => m.id);
}

// ============================================================================
// POST Handler - Bulk Operations
// ============================================================================

/**
 * POST /api/organizations/[orgId]/members/bulk
 * Perform bulk operations on member-branch assignments
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  try {
    // Verify admin access
    const hasAccess = await verifyAdminAccess(orgId, user.id);
    if (!hasAccess) {
      return NextResponse.json(
        { ok: false, error: "Admin access required for bulk operations" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parseResult = bulkOperationSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid request", details: parseResult.error.flatten() },
        { status: 400 }
      );
    }

    const operation = parseResult.data;

    // Verify members exist
    const validMemberIds = await verifyMembersExist(operation.memberIds, orgId);
    if (validMemberIds.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No valid members found" },
        { status: 400 }
      );
    }

    let result: { affected: number; skipped: number };

    switch (operation.action) {
      case "assign":
        result = await handleBulkAssign(orgId, validMemberIds, operation);
        break;
      case "unassign":
        result = await handleBulkUnassign(orgId, validMemberIds, operation);
        break;
      case "update_role":
        result = await handleBulkUpdateRole(orgId, validMemberIds, operation);
        break;
      case "transfer":
        result = await handleBulkTransfer(orgId, validMemberIds, operation);
        break;
    }

    return NextResponse.json({
      ok: true,
      ...result,
      requested: operation.memberIds.length,
      invalidMembers: operation.memberIds.length - validMemberIds.length,
    });
  } catch (error) {
    console.error("Bulk operation error:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to perform bulk operation" },
      { status: 500 }
    );
  }
}

// ============================================================================
// Bulk Operation Handlers
// ============================================================================

async function handleBulkAssign(
  orgId: string,
  memberIds: string[],
  operation: z.infer<typeof bulkAssignSchema>
): Promise<{ affected: number; skipped: number }> {
  // Verify branch exists
  const branchExists = await verifyBranchExists(operation.branchId, orgId);
  if (!branchExists) {
    throw new Error("Branch not found");
  }

  // Get existing assignments to avoid duplicates
  const existing = await db
    .select({ membershipId: branchMemberships.membershipId })
    .from(branchMemberships)
    .where(
      and(
        eq(branchMemberships.branchId, operation.branchId),
        inArray(branchMemberships.membershipId, memberIds)
      )
    );

  const existingSet = new Set(existing.map((e) => e.membershipId));
  const toAssign = memberIds.filter((id) => !existingSet.has(id));

  if (toAssign.length === 0) {
    return { affected: 0, skipped: memberIds.length };
  }

  // Insert new assignments
  await db.insert(branchMemberships).values(
    toAssign.map((membershipId) => ({
      membershipId,
      branchId: operation.branchId,
      role: operation.role,
      isPrimary: false,
    }))
  );

  return { affected: toAssign.length, skipped: existingSet.size };
}

async function handleBulkUnassign(
  orgId: string,
  memberIds: string[],
  operation: z.infer<typeof bulkUnassignSchema>
): Promise<{ affected: number; skipped: number }> {
  // Verify branch exists
  const branchExists = await verifyBranchExists(operation.branchId, orgId);
  if (!branchExists) {
    throw new Error("Branch not found");
  }

  // Delete assignments
  const result = await db
    .delete(branchMemberships)
    .where(
      and(
        eq(branchMemberships.branchId, operation.branchId),
        inArray(branchMemberships.membershipId, memberIds)
      )
    )
    .returning({ id: branchMemberships.id });

  return { affected: result.length, skipped: memberIds.length - result.length };
}

async function handleBulkUpdateRole(
  orgId: string,
  memberIds: string[],
  operation: z.infer<typeof bulkUpdateRoleSchema>
): Promise<{ affected: number; skipped: number }> {
  // Verify branch exists
  const branchExists = await verifyBranchExists(operation.branchId, orgId);
  if (!branchExists) {
    throw new Error("Branch not found");
  }

  // Update roles
  const result = await db
    .update(branchMemberships)
    .set({ role: operation.role, updatedAt: new Date() })
    .where(
      and(
        eq(branchMemberships.branchId, operation.branchId),
        inArray(branchMemberships.membershipId, memberIds)
      )
    )
    .returning({ id: branchMemberships.id });

  return { affected: result.length, skipped: memberIds.length - result.length };
}

async function handleBulkTransfer(
  orgId: string,
  memberIds: string[],
  operation: z.infer<typeof bulkTransferSchema>
): Promise<{ affected: number; skipped: number }> {
  // Verify both branches exist
  const [fromExists, toExists] = await Promise.all([
    verifyBranchExists(operation.fromBranchId, orgId),
    verifyBranchExists(operation.toBranchId, orgId),
  ]);

  if (!fromExists || !toExists) {
    throw new Error("One or both branches not found");
  }

  // Get existing assignments in source branch
  const sourceAssignments = await db
    .select({
      id: branchMemberships.id,
      membershipId: branchMemberships.membershipId,
      role: branchMemberships.role,
      isPrimary: branchMemberships.isPrimary,
    })
    .from(branchMemberships)
    .where(
      and(
        eq(branchMemberships.branchId, operation.fromBranchId),
        inArray(branchMemberships.membershipId, memberIds)
      )
    );

  if (sourceAssignments.length === 0) {
    return { affected: 0, skipped: memberIds.length };
  }

  // Check for existing assignments in target branch
  const targetExisting = await db
    .select({ membershipId: branchMemberships.membershipId })
    .from(branchMemberships)
    .where(
      and(
        eq(branchMemberships.branchId, operation.toBranchId),
        inArray(
          branchMemberships.membershipId,
          sourceAssignments.map((a) => a.membershipId)
        )
      )
    );

  const targetExistingSet = new Set(targetExisting.map((e) => e.membershipId));
  const toTransfer = sourceAssignments.filter(
    (a) => !targetExistingSet.has(a.membershipId)
  );

  if (toTransfer.length === 0) {
    return { affected: 0, skipped: sourceAssignments.length };
  }

  // Perform transfer in a transaction-like manner
  // 1. Insert into target branch
  await db.insert(branchMemberships).values(
    toTransfer.map((a) => ({
      membershipId: a.membershipId,
      branchId: operation.toBranchId,
      role: operation.role || a.role,
      isPrimary: a.isPrimary,
    }))
  );

  // 2. Delete from source branch
  await db
    .delete(branchMemberships)
    .where(
      inArray(
        branchMemberships.id,
        toTransfer.map((a) => a.id)
      )
    );

  return {
    affected: toTransfer.length,
    skipped: sourceAssignments.length - toTransfer.length + (memberIds.length - sourceAssignments.length),
  };
}

