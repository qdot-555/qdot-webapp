import { NextRequest, NextResponse } from "next/server";
import { getServerUser, getUserContext } from "@/lib/auth";
import { canManageCustomers } from "@/lib/auth/roles";
import { db } from "@/data/store";
import { customers } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { updateCustomerSchema } from "@/lib/validations";
import { customerSearchFields } from "@/lib/search/search-fields";
import { listOpenCustomerTasks } from "@/lib/customers/open-tasks";
import { actorDisplayName, postCustomerRemovedNotes } from "@/lib/customers/removal-notes";
import { logAuditEvent } from "@/lib/audit/log";

type RouteContext = { params: Promise<{ customerId: string }> };

/**
 * GET /api/customers/[customerId]
 * Get a specific customer by ID
 */
export async function GET(req: NextRequest, context: RouteContext) {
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

  const { customerId } = await context.params;

  try {
    const customer = await db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, customerId),
          eq(customers.workspaceId, ctx.activeWorkspace.id)
        )
      )
      .limit(1)
      .then((rows) => rows[0]);

    if (!customer) {
      return NextResponse.json({ ok: false, error: "Customer not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, customer });
  } catch (e) {
    console.error("Error fetching customer:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

/**
 * PATCH /api/customers/[customerId]
 * Update a customer
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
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

  const { customerId } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = updateCustomerSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const data = parse.data;

  try {
    // Verify customer belongs to workspace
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

    if (existing.removedAt) {
      return NextResponse.json(
        { ok: false, error: "Restore this customer before editing." },
        { status: 409 }
      );
    }

    // Build update object with only provided fields
    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    
    if (data.customerName !== undefined) updateData.customerName = data.customerName;
    if (data.phoneNumber !== undefined) updateData.phoneNumber = data.phoneNumber;
    if (data.email !== undefined) updateData.email = data.email;
    if (data.companyName !== undefined) updateData.companyName = data.companyName || null;
    if (data.companyAddress !== undefined) updateData.companyAddress = data.companyAddress || null;
    if (data.companyPhone !== undefined) updateData.companyPhone = data.companyPhone || null;
    if (data.gstin !== undefined) updateData.gstin = data.gstin ? data.gstin.toUpperCase() : null;
    if (data.openingBalance !== undefined) updateData.openingBalance = data.openingBalance || null;
    if (data.balanceType !== undefined) updateData.balanceType = data.balanceType || null;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;

    Object.assign(
      updateData,
      customerSearchFields({
        phoneNumber: data.phoneNumber,
        companyPhone: data.companyPhone,
        gstin: data.gstin !== undefined ? (data.gstin ? data.gstin.toUpperCase() : null) : undefined,
      })
    );

    const updated = await db
      .update(customers)
      .set(updateData)
      .where(eq(customers.id, customerId))
      .returning();

    if (updated[0]) {
      logAuditEvent({
        orgId: ctx.activeWorkspace.orgId,
        workspaceId: ctx.activeWorkspace.id,
        actorUserId: user.id,
        action: "customer.updated",
        entityType: "customer",
        entityId: customerId,
        meta: { customerName: updated[0].customerName, companyName: updated[0].companyName },
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, customer: updated[0] });
  } catch (e) {
    console.error("Error updating customer:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

/**
 * DELETE /api/customers/[customerId]
 * Soft-remove a customer from the account (owner/admin). Records are kept.
 */
export async function DELETE(req: NextRequest, context: RouteContext) {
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
      { ok: false, error: "Only owners and admins can remove customers." },
      { status: 403 }
    );
  }

  const { customerId } = await context.params;

  try {
    const existing = await db
      .select({
        id: customers.id,
        customerName: customers.customerName,
        removedAt: customers.removedAt,
      })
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

    if (existing.removedAt) {
      return NextResponse.json(
        { ok: false, error: "Customer is already removed from the account." },
        { status: 409 }
      );
    }

    const { tasks: openTasks } = await listOpenCustomerTasks(db, {
      customerId,
      workspaceId: ctx.activeWorkspace.id,
      limit: 200,
    });
    const actorName = await actorDisplayName(user.id, user.email);

    const now = new Date();
    await db
      .update(customers)
      .set({
        removedAt: now,
        removedByUserId: user.id,
        userId: null,
        updatedAt: now,
      })
      .where(eq(customers.id, customerId));

    await postCustomerRemovedNotes({
      openTasks,
      authorUserId: user.id,
      customerName: existing.customerName,
      actorName,
    });

    logAuditEvent({
      orgId: ctx.activeWorkspace.orgId,
      workspaceId: ctx.activeWorkspace.id,
      actorUserId: user.id,
      action: "customer.deleted",
      entityType: "customer",
      entityId: customerId,
      meta: { customerName: existing.customerName },
    }).catch(() => {});

    return NextResponse.json({ ok: true, message: "Customer removed from the account" });
  } catch (e) {
    console.error("Error removing customer:", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

