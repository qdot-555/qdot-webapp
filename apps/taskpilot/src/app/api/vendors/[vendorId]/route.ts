import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { vendors } from "@/db/schema";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { patchVendorSchema } from "@/lib/validations/vendor";

type RouteContext = { params: Promise<{ vendorId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId || !ctx?.activeWorkspace) {
      return NextResponse.json({ ok: false, error: "Organization required" }, { status: 400 });
    }

    if (!canManageWorkspace(ctx.activeWorkspace.role)) {
      return NextResponse.json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const { vendorId } = await context.params;

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }

    const parse = patchVendorSchema.safeParse(json);
    if (!parse.success) {
      return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }

    const body = parse.data;
    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) updateData.name = body.name ? body.name.trim() : body.name;
    if (body.contactPerson !== undefined) updateData.contactPerson = body.contactPerson || null;
    if (body.email !== undefined) updateData.email = body.email || null;
    if (body.phoneNumber !== undefined) updateData.phoneNumber = body.phoneNumber || null;
    if (body.address !== undefined) updateData.address = body.address || null;
    if (body.gstin !== undefined) updateData.gstin = body.gstin ? body.gstin.toUpperCase() : null;
    if (body.pan !== undefined) updateData.pan = body.pan ? body.pan.toUpperCase() : null;
    if (body.paymentTerms !== undefined) updateData.paymentTerms = body.paymentTerms || null;
    if (body.servicesProvided !== undefined) updateData.servicesProvided = body.servicesProvided || null;

    const [updated] = await db
      .update(vendors)
      .set(updateData)
      .where(and(eq(vendors.id, vendorId), eq(vendors.orgId, orgId)))
      .returning();

    if (!updated) {
      return NextResponse.json({ ok: false, error: "Vendor not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, vendor: updated });
  } catch (error) {
    console.error("Error updating vendor:", error);
    return NextResponse.json({ ok: false, error: "Failed to update vendor" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId || !ctx?.activeWorkspace) {
      return NextResponse.json({ ok: false, error: "Organization required" }, { status: 400 });
    }

    if (!canManageWorkspace(ctx.activeWorkspace.role)) {
      return NextResponse.json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const { vendorId } = await context.params;

    const [deleted] = await db
      .delete(vendors)
      .where(and(eq(vendors.id, vendorId), eq(vendors.orgId, orgId)))
      .returning({ id: vendors.id });

    if (!deleted) {
      return NextResponse.json({ ok: false, error: "Vendor not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting vendor:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete vendor" }, { status: 500 });
  }
}
