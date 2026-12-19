import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { billingError, isUuid, requireBillingContext } from "@/lib/billing/server";
import { getPurchase, purchaseFailure, removePurchase, updatePurchase } from "@/lib/purchases/server";
import { purchaseInputSchema } from "@/lib/purchases/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("That bill was not found.", 404);
  try {
    const bill = await getPurchase(ctx, id);
    if (!bill) return billingError("That bill was not found.", 404);
    return NextResponse.json({ ok: true, bill, canEdit: ctx.canEdit }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return purchaseFailure(e, "load the bill");
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view purchases, but not change them.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("That bill was not found.", 404);
  const parsed = purchaseInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Check the bill.", 400);
  try {
    await updatePurchase(ctx, id, parsed.data);
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return purchaseFailure(e, "save the bill");
  }
}

/** Deletes a draft; cancels a saved bill. */
export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view purchases, but not change them.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("That bill was not found.", 404);
  try {
    const result = await removePurchase(ctx, id);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return purchaseFailure(e, "remove the bill");
  }
}
