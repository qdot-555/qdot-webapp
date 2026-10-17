import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { marketplaceOrders } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

type RouteContext = { params: Promise<{ orderId: string }> };

/** Orders are only ever cancelled from here; the shop places them. */
const cancelSchema = z.object({ cancelReason: z.string().trim().max(200).optional() });

/** The org an order is filed under: the active organization, or the user's own. */
async function ownerOf(userId: string) {
  const ctx = await getUserContext();
  return ctx?.activeWorkspace?.orgId ?? userId;
}

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const { orderId } = await context.params;
    const orgId = await ownerOf(user.id);
    const [order] = await db
      .select()
      .from(marketplaceOrders)
      .where(and(eq(marketplaceOrders.id, orderId), eq(marketplaceOrders.orgId, orgId)))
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
    const orgId = await ownerOf(user.id);
    const parsed = cancelSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "The cancel reason is at most 200 characters." }, { status: 400 });
    }

    const mine = and(eq(marketplaceOrders.id, orderId), eq(marketplaceOrders.orgId, orgId));
    const now = new Date();
    const [updated] = await db
      .update(marketplaceOrders)
      .set({ status: "cancelled", cancelReason: parsed.data.cancelReason || null, cancelledAt: now, updatedAt: now })
      .where(and(mine, eq(marketplaceOrders.status, "placed")))
      .returning();
    if (updated) return NextResponse.json({ ok: true, order: updated });

    // Cancelled already: the first cancel stands.
    const [existing] = await db.select().from(marketplaceOrders).where(mine).limit(1);
    if (!existing) return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
    return NextResponse.json({ ok: true, order: existing });
  } catch (error) {
    console.error("Error updating order:", error);
    return NextResponse.json({ ok: false, error: "Failed to update order" }, { status: 500 });
  }
}
