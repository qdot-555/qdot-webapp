import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { billingError, isUuid, requireBillingContext } from "@/lib/billing/server";
import { addPurchasePayment, purchaseFailure } from "@/lib/purchases/server";
import { purchasePaymentSchema } from "@/lib/purchases/validation";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/billing/purchases/:id/payments: a payment made to the supplier. */
export async function POST(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view purchases, but not record payments.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("That bill was not found.", 404);
  const parsed = purchasePaymentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Check the payment.", 400);
  try {
    const { id: paymentId } = await addPurchasePayment(ctx, id, parsed.data);
    return NextResponse.json({ ok: true, id: paymentId }, { status: 201 });
  } catch (e) {
    return purchaseFailure(e, "record the payment");
  }
}
