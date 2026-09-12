import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { licenses } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(_req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, licenses: [] });

    const rows = await db
      .select()
      .from(licenses)
      .where(eq(licenses.orgId, orgId))
      .orderBy(desc(licenses.expiryDate));

    return NextResponse.json({ ok: true, licenses: rows });
  } catch (error) {
    console.error("Error fetching licenses:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch licenses" }, { status: 500 });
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
      .insert(licenses)
      .values({
        orgId,
        name: body.name,
        licenseNumber: body.licenseNumber,
        issuingAuthority: body.issuingAuthority || null,
        issueDate: body.issueDate ? new Date(body.issueDate) : null,
        expiryDate: new Date(body.expiryDate),
        renewalReminderDays: body.renewalReminderDays ? parseInt(body.renewalReminderDays, 10) : 30,
        status: body.status || "active",
        notes: body.notes || null,
        documentUrl: body.documentUrl || null,
      })
      .returning();

    return NextResponse.json({ ok: true, license: row }, { status: 201 });
  } catch (error) {
    console.error("Error creating license:", error);
    return NextResponse.json({ ok: false, error: "Failed to create license" }, { status: 500 });
  }
}
