import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/data/store";
import { vendors } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";
import { buildIlikePattern } from "@/lib/search/normalize";

export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, vendors: [] });

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("q") ?? "").trim();

    const conditions = [eq(vendors.orgId, orgId)];
    if (search.length > 0) {
      const like = buildIlikePattern(search);
      conditions.push(
        or(
          ilike(vendors.name, like),
          ilike(vendors.contactPerson, like),
          ilike(vendors.gstin, like),
          ilike(vendors.pan, like)
        )!
      );
    }

    const rows = await db
      .select()
      .from(vendors)
      .where(and(...conditions))
      .orderBy(desc(vendors.createdAt));

    return NextResponse.json({ ok: true, vendors: rows });
  } catch (error) {
    console.error("Error fetching vendors:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch vendors" }, { status: 500 });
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
      .insert(vendors)
      .values({
        orgId,
        workspaceId: ctx.activeWorkspace.id,
        name: body.name,
        contactPerson: body.contactPerson || null,
        email: body.email || null,
        phoneNumber: body.phoneNumber || null,
        address: body.address || null,
        gstin: body.gstin ? body.gstin.toUpperCase() : null,
        pan: body.pan ? body.pan.toUpperCase() : null,
        paymentTerms: body.paymentTerms || null,
        servicesProvided: body.servicesProvided || null,
      })
      .returning();

    return NextResponse.json({ ok: true, vendor: row }, { status: 201 });
  } catch (error) {
    console.error("Error creating vendor:", error);
    return NextResponse.json({ ok: false, error: "Failed to create vendor" }, { status: 500 });
  }
}
