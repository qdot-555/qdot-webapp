import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { dscCertificates } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

type RouteContext = { params: Promise<{ dscId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { dscId } = await context.params;
    const body = await req.json();

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (body.holderName !== undefined) updateData.holderName = body.holderName;
    if (body.designation !== undefined) updateData.designation = body.designation;
    if (body.pan !== undefined) updateData.pan = body.pan ? body.pan.toUpperCase() : null;
    if (body.issuingAuthority !== undefined) updateData.issuingAuthority = body.issuingAuthority;
    if (body.validTo !== undefined) updateData.validTo = new Date(body.validTo);
    if (body.status !== undefined) updateData.status = body.status;
    if (body.storageLocation !== undefined) updateData.storageLocation = body.storageLocation;
    if (body.notes !== undefined) updateData.notes = body.notes;

    const [updated] = await db
      .update(dscCertificates)
      .set(updateData)
      .where(and(eq(dscCertificates.id, dscId), orgId ? eq(dscCertificates.orgId, orgId) : undefined))
      .returning();

    return NextResponse.json({ ok: true, certificate: updated });
  } catch (error) {
    console.error("Error updating DSC certificate:", error);
    return NextResponse.json({ ok: false, error: "Failed to update certificate" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { dscId } = await context.params;

    await db
      .delete(dscCertificates)
      .where(and(eq(dscCertificates.id, dscId), orgId ? eq(dscCertificates.orgId, orgId) : undefined));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting DSC certificate:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete certificate" }, { status: 500 });
  }
}
