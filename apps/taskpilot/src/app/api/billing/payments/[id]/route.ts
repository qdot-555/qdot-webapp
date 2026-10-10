import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import {
  billingError,
  billingFailure,
  isUuid,
  refreshAmountPaid,
  requireBillingContext,
} from "@/lib/billing/server";

type RouteContext = { params: Promise<{ id: string }> };

/** DELETE /api/billing/payments/[id] — owners and admins, for a payment entered by mistake. */
export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canManage) return billingError("Only owners and admins can delete payments.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Payment not found.", 404);

  try {
    const deleted = await db.transaction(async (tx) => {
      const [payment] = await tx
        .select({ documentId: billingPayments.documentId })
        .from(billingPayments)
        .where(and(eq(billingPayments.id, id), eq(billingPayments.workspaceId, ctx.workspaceId)))
        .limit(1);
      if (!payment) return false;

      // Lock the invoice so its total cannot be edited below the new balance meanwhile.
      await tx
        .select({ id: billingDocuments.id })
        .from(billingDocuments)
        .where(eq(billingDocuments.id, payment.documentId))
        .for("update");
      await tx.delete(billingPayments).where(eq(billingPayments.id, id));
      await refreshAmountPaid(tx, payment.documentId);
      return true;
    });
    if (!deleted) return billingError("Payment not found.", 404);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return billingFailure(e, "delete the payment");
  }
}
