import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { dscCertificates } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(_req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, certificates: [] });

    const rows = await db
      .select()
      .from(dscCertificates)
      .where(eq(dscCertificates.orgId, orgId))
      .orderBy(desc(dscCertificates.validTo));

    return NextResponse.json({ ok: true, certificates: rows });
  } catch (error) {
    console.error("Error fetching DSC certificates:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch certificates" }, { status: 500 });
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
      .insert(dscCertificates)
      .values({
        orgId,
        holderName: body.holderName,
        designation: body.designation || null,
        pan: body.pan ? body.pan.toUpperCase() : null,
        issuingAuthority: body.issuingAuthority || null,
        certificateClass: body.certificateClass || "class_3",
        serialNumber: body.serialNumber || null,
        validFrom: body.validFrom ? new Date(body.validFrom) : null,
        validTo: new Date(body.validTo),
        tokenType: body.tokenType || "usb_dongle",
        storageLocation: body.storageLocation || null,
        status: body.status || "active",
        notes: body.notes || null,
      })
      .returning();

    return NextResponse.json({ ok: true, certificate: row }, { status: 201 });
  } catch (error) {
    console.error("Error creating DSC certificate:", error);
    return NextResponse.json({ ok: false, error: "Failed to create certificate" }, { status: 500 });
  }
}
