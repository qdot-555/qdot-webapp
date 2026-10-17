import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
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

const money = z.number().nonnegative().max(1e12);

/** The order as the shop froze it; see `buildOrder` in the shop. */
const orderSchema = z.object({
  id: z.string().regex(/^TP-\d{8}-[A-Z0-9]{1,8}$/, "Invalid order id"),
  placedAt: z.string().max(40),
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1).max(100),
        item: z.string().min(1).max(200),
        quantity: z.number().positive().max(9_999_999),
        unitCode: z.string().max(40),
        unitTotal: money,
        taxable: money,
        tax: money,
        total: money,
      })
    )
    .min(1)
    .max(200),
  totals: z.object({ taxable: money, tax: money, total: money }).passthrough(),
  address: z
    .object({
      name: z.string().min(1).max(120),
      phone: z.string().max(20),
      state: z.string().min(1).max(100),
    })
    .passthrough(),
  payment: z.object({ method: z.string().max(40), label: z.string().max(80), detail: z.string().max(120).optional() }),
});

/**
 * POST /api/marketplace/orders — keep the seller's copy of an order the shop
 * placed. The id comes from the shop, so saving the same order twice keeps
 * the first copy.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId ?? user.id;

    const parsed = orderSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid order" },
        { status: 400 }
      );
    }
    const body = parsed.data;
    const placedAt = Number.isNaN(Date.parse(body.placedAt)) ? new Date() : new Date(body.placedAt);
    const [inserted] = await db
      .insert(marketplaceOrders)
      .values({
        id: body.id,
        orgId,
        workspaceId: ctx?.activeWorkspace?.id ?? null,
        buyerUserId: user.id,
        status: "placed",
        subtotal: body.totals.taxable.toFixed(2),
        taxAmount: body.totals.tax.toFixed(2),
        totalAmount: body.totals.total.toFixed(2),
        deliveryAddress: body.address,
        paymentChoice: body.payment,
        lines: body.lines,
        placedAt,
      })
      .onConflictDoNothing({ target: marketplaceOrders.id })
      .returning();
    if (inserted) return NextResponse.json({ ok: true, order: inserted }, { status: 201 });

    const [existing] = await db
      .select()
      .from(marketplaceOrders)
      .where(and(eq(marketplaceOrders.id, body.id), eq(marketplaceOrders.orgId, orgId)))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ ok: false, error: "That order id is already used." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, order: existing });
  } catch (error) {
    console.error("Error placing marketplace order:", error);
    return NextResponse.json({ ok: false, error: "Failed to place order" }, { status: 500 });
  }
}
