import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { documentRegister } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, records: [] });

    const { searchParams } = new URL(req.url);
    const direction = searchParams.get("direction"); // 'inward' or 'outward'

    const conditions = [eq(documentRegister.orgId, orgId)];
    if (direction) {
      conditions.push(eq(documentRegister.direction, direction));
    }

    const rows = await db
      .select()
      .from(documentRegister)
      .where(and(...conditions))
      .orderBy(desc(documentRegister.entryDate));

    return NextResponse.json({ ok: true, records: rows });
  } catch (error) {
    console.error("Error fetching document register:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch register" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: false, error: "Organization required" }, { status: 400 });

    const body = await req.json();
    const [row] = await db
      .insert(documentRegister)
      .values({
        orgId,
        direction: body.direction || "inward",
        refNo: body.refNo,
        subject: body.subject,
        sender: body.sender || null,
        recipient: body.recipient || null,
        entryDate: body.entryDate ? new Date(body.entryDate) : new Date(),
        dispatchDate: body.dispatchDate ? new Date(body.dispatchDate) : null,
        deliveryMode: body.deliveryMode || "courier",
        trackingNumber: body.trackingNumber || null,
        remarks: body.remarks || null,
        attachmentUrl: body.attachmentUrl || null,
        createdByUserId: user.id,
      })
      .returning();

    return NextResponse.json({ ok: true, record: row }, { status: 201 });
  } catch (error) {
    console.error("Error creating document register entry:", error);
    return NextResponse.json({ ok: false, error: "Failed to create entry" }, { status: 500 });
  }
}
