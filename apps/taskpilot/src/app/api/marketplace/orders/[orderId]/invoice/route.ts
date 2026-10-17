import { NextRequest, NextResponse } from "next/server";
import { billingError, billingFailure, requireBillingContext } from "@/lib/billing/server";
import { openOrderInvoice } from "@/lib/billing/order-invoice";

type RouteContext = { params: Promise<{ orderId: string }> };

/**
 * POST /api/marketplace/orders/[orderId]/invoice — open the draft invoice for
 * a shop order, or the one already opened. The draft is reviewed and issued
 * from billing.
 */
export async function POST(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot create invoices.", 403);
  const { orderId } = await context.params;

  try {
    const { id, created } = await openOrderInvoice(ctx, orderId);
    return NextResponse.json({ ok: true, id, created }, { status: created ? 201 : 200 });
  } catch (e) {
    return billingFailure(e, "create the invoice for this order");
  }
}
