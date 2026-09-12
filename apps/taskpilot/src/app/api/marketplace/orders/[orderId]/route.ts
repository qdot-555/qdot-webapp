import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { marketplaceOrders } from "@/db/schema";
import { getServerUser } from "@/lib/auth";

type RouteContext = { params: Promise<{ orderId: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const { orderId } = await context.params;
    const [order] = await db
      .select()
      .from(marketplaceOrders)
      .where(eq(marketplaceOrders.id, orderId))
      .limit(1);

    if (!order) return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
    return NextResponse.json({ ok: true, order });
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch order" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const { orderId } = await context.params;
    const body = await req.json();

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (body.status !== undefined) updateData.status = body.status;
    if (body.cancelReason !== undefined) {
      updateData.cancelReason = body.cancelReason;
      updateData.status = "cancelled";
      updateData.cancelledAt = new Date();
    }

    const [updated] = await db
      .update(marketplaceOrders)
      .set(updateData)
      .where(eq(marketplaceOrders.id, orderId))
      .returning();

    return NextResponse.json({ ok: true, order: updated });
  } catch (error) {
    console.error("Error updating order:", error);
    return NextResponse.json({ ok: false, error: "Failed to update order" }, { status: 500 });
  }
}
