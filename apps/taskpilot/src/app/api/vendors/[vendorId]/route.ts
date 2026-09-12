import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { vendors } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

type RouteContext = { params: Promise<{ vendorId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { vendorId } = await context.params;
    const body = await req.json();

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) updateData.name = body.name;
    if (body.contactPerson !== undefined) updateData.contactPerson = body.contactPerson;
    if (body.email !== undefined) updateData.email = body.email;
    if (body.phoneNumber !== undefined) updateData.phoneNumber = body.phoneNumber;
    if (body.address !== undefined) updateData.address = body.address;
    if (body.gstin !== undefined) updateData.gstin = body.gstin ? body.gstin.toUpperCase() : null;
    if (body.pan !== undefined) updateData.pan = body.pan ? body.pan.toUpperCase() : null;
    if (body.paymentTerms !== undefined) updateData.paymentTerms = body.paymentTerms;
    if (body.servicesProvided !== undefined) updateData.servicesProvided = body.servicesProvided;

    const [updated] = await db
      .update(vendors)
      .set(updateData)
      .where(and(eq(vendors.id, vendorId), orgId ? eq(vendors.orgId, orgId) : undefined))
      .returning();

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
    const { vendorId } = await context.params;

    await db
      .delete(vendors)
      .where(and(eq(vendors.id, vendorId), orgId ? eq(vendors.orgId, orgId) : undefined));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting vendor:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete vendor" }, { status: 500 });
  }
}
