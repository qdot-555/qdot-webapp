import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { billingError, isUuid, requireBillingContext } from "@/lib/billing/server";
import { deletePurchasePayment, purchaseFailure } from "@/lib/purchases/server";

type RouteContext = { params: Promise<{ id: string; paymentId: string }> };

export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view purchases, but not change payments.", 403);
  const { id, paymentId } = await context.params;
  if (!isUuid(id) || !isUuid(paymentId)) return billingError("That payment was not found.", 404);
  try {
    await deletePurchasePayment(ctx, id, paymentId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return purchaseFailure(e, "remove the payment");
  }
}
