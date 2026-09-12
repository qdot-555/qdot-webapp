import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { licenses } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

type RouteContext = { params: Promise<{ licenseId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { licenseId } = await context.params;
    const body = await req.json();

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (body.name !== undefined) updateData.name = body.name;
    if (body.licenseNumber !== undefined) updateData.licenseNumber = body.licenseNumber;
    if (body.issuingAuthority !== undefined) updateData.issuingAuthority = body.issuingAuthority;
    if (body.issueDate !== undefined) updateData.issueDate = body.issueDate ? new Date(body.issueDate) : null;
    if (body.expiryDate !== undefined) updateData.expiryDate = new Date(body.expiryDate);
    if (body.renewalReminderDays !== undefined) updateData.renewalReminderDays = parseInt(body.renewalReminderDays, 10);
    if (body.status !== undefined) updateData.status = body.status;
    if (body.notes !== undefined) updateData.notes = body.notes;

    const [updated] = await db
      .update(licenses)
      .set(updateData)
      .where(and(eq(licenses.id, licenseId), orgId ? eq(licenses.orgId, orgId) : undefined))
      .returning();

    return NextResponse.json({ ok: true, license: updated });
  } catch (error) {
    console.error("Error updating license:", error);
    return NextResponse.json({ ok: false, error: "Failed to update license" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { licenseId } = await context.params;

    await db
      .delete(licenses)
      .where(and(eq(licenses.id, licenseId), orgId ? eq(licenses.orgId, orgId) : undefined));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting license:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete license" }, { status: 500 });
  }
}
