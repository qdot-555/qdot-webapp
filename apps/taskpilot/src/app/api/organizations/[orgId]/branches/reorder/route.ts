import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { memberships, branches } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

// Schema for reordering branches
const ReorderSchema = z.object({
  branches: z.array(
    z.object({
      branchId: z.string().uuid(),
      position: z.number().int().min(0),
    })
  ),
});

/**
 * PATCH /api/organizations/[orgId]/branches/reorder
 * Reorder branches (admin/owner only)
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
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

  const parse = ReorderSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { branches: branchPositions } = parse.data;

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
        { ok: false, error: "Only admins can reorder branches" },
        { status: 403 }
      );
    }

    // Update positions for each branch
    for (const { branchId, position } of branchPositions) {
      await db
        .update(branches)
        .set({ position, updatedAt: new Date() })
        .where(
          and(
            eq(branches.id, branchId),
            eq(branches.orgId, orgId)
          )
        );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error reordering branches:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to reorder branches" },
      { status: 500 }
    );
  }
}

