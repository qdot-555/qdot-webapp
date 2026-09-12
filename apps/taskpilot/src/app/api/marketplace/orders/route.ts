import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { marketplaceOrders } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(_req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;

    const orders = await db
      .select()
      .from(marketplaceOrders)
      .where(
        orgId
          ? eq(marketplaceOrders.orgId, orgId)
          : eq(marketplaceOrders.buyerUserId, user.id)
      )
      .orderBy(desc(marketplaceOrders.placedAt))
      .limit(50);

    return NextResponse.json({ ok: true, orders });
  } catch (error) {
    console.error("Error fetching marketplace orders:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch orders" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId ?? user.id;

    const body = await req.json();
    const placedAt = new Date();
    const [order] = await db
      .insert(marketplaceOrders)
      .values({
        id: body.id || `ORD-${Date.now()}`,
        orgId,
        buyerUserId: user.id,
        status: "placed",
        subtotal: String(body.subtotal || "0.00"),
        taxAmount: String(body.taxAmount || "0.00"),
        totalAmount: String(body.totalAmount || body.total || "0.00"),
        deliveryAddress: body.deliveryAddress || body.address || {},
        paymentChoice: body.paymentChoice || body.payment || {},
        lines: body.lines || [],
        placedAt,
      })
      .returning();

    return NextResponse.json({ ok: true, order }, { status: 201 });
  } catch (error) {
    console.error("Error placing marketplace order:", error);
    return NextResponse.json({ ok: false, error: "Failed to place order" }, { status: 500 });
  }
}
