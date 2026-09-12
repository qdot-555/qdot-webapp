import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { catalogueStockEntries } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, entries: [] });

    const { searchParams } = new URL(req.url);
    const itemId = searchParams.get("itemId");
    if (!itemId) return NextResponse.json({ ok: false, error: "itemId required" }, { status: 400 });

    const entries = await db
      .select()
      .from(catalogueStockEntries)
      .where(and(eq(catalogueStockEntries.orgId, orgId), eq(catalogueStockEntries.itemId, itemId)))
      .orderBy(desc(catalogueStockEntries.createdAt));

    return NextResponse.json({ ok: true, entries });
  } catch (error) {
    console.error("Error fetching stock ledger:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch stock" }, { status: 500 });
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
    const [entry] = await db
      .insert(catalogueStockEntries)
      .values({
        orgId,
        itemId: body.itemId,
        quantity: parseInt(body.quantity, 10),
        direction: body.direction || "in",
        reason: body.reason,
        referenceDoc: body.referenceDoc || null,
        actorUserId: user.id,
      })
      .returning();

    return NextResponse.json({ ok: true, entry }, { status: 201 });
  } catch (error) {
    console.error("Error recording stock entry:", error);
    return NextResponse.json({ ok: false, error: "Failed to record stock entry" }, { status: 500 });
  }
}
