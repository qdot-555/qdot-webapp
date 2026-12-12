import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { canManageCustomers } from "@/lib/auth/roles";
import { db } from "@/data/store";
import { customers } from "@/db/schema";
import { eq, and } from "drizzle-orm";

type RouteContext = { params: Promise<{ customerId: string }> };

/**
 * POST /api/customers/[customerId]/restore
 * Restore a soft-removed customer (owner/admin). Portal access is not restored.
 */
export async function POST(_req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  if (!ctx?.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace. Please select a workspace." },
      { status: 400 }
    );
  }

  if (!canManageCustomers(ctx.activeWorkspace.role)) {
    return NextResponse.json(
      { ok: false, error: "Only owners and admins can restore customers." },
      { status: 403 }
    );
  }

  const { customerId } = await context.params;

  try {
    const existing = await db
      .select({ id: customers.id, removedAt: customers.removedAt })
      .from(customers)
      .where(
        and(
          eq(customers.id, customerId),
          eq(customers.workspaceId, ctx.activeWorkspace.id)
        )
      )
      .limit(1)
      .then((rows) => rows[0]);

    if (!existing) {
      return NextResponse.json({ ok: false, error: "Customer not found" }, { status: 404 });
    }

    if (!existing.removedAt) {
      return NextResponse.json(
        { ok: false, error: "Customer is not removed from the account." },
        { status: 409 }
      );
    }

    const [customer] = await db
      .update(customers)
      .set({
        removedAt: null,
        removedByUserId: null,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, customerId))
      .returning();

    return NextResponse.json({ ok: true, customer });
  } catch (e) {
    console.error("Error restoring customer:", e);
    return handleApiError(e, "An unexpected error occurred");
  }
}
import { handleApiError } from "@/lib/api-error";
