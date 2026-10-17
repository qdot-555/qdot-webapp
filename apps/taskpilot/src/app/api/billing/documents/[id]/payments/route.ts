import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import { toPaise } from "@/lib/billing/calc";
import {
  BillingInputError,
  isUuid,
  billingError,
  billingFailure,
  refreshAmountPaid,
  requireBillingContext,
} from "@/lib/billing/server";
import { billingPaymentInputSchema } from "@/lib/billing/validation";
import { payablePaise, todayIst } from "@/lib/billing/types";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/billing/documents/[id]/payments — record money received. */
export async function POST(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot record payments.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Invoice not found.", 404);

  const parsed = billingPaymentInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return billingError(parsed.error.issues[0]?.message ?? "Invalid payment", 400);
  }
  const input = parsed.data;

  try {
    const paymentId = await db.transaction(async (tx) => {
      // Locked, so two payments entered at once cannot together overpay it.
      const [doc] = await tx
        .select()
        .from(billingDocuments)
        .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)))
        .for("update")
        .limit(1);
      if (!doc || doc.docType !== "invoice") throw new BillingInputError("Invoice not found.");
      if (doc.status !== "active") {
        throw new BillingInputError(
          doc.status === "draft" ? "Issue the draft before recording a payment." : "A cancelled invoice cannot take payments."
        );
      }

      const balance = payablePaise(doc) - toPaise(doc.amountPaid);
      if (toPaise(input.amount) > balance) {
        throw new BillingInputError(
          balance <= 0
            ? "This invoice is already paid in full."
            : "That is more than the balance due on this invoice."
        );
      }
      if (input.paidOn < doc.issueDate) {
        throw new BillingInputError("The payment date cannot be before the invoice date.");
      }
      if (input.paidOn > todayIst()) {
        throw new BillingInputError("The payment date cannot be in the future.");
      }

      const [payment] = await tx
        .insert(billingPayments)
        .values({
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          documentId: id,
          amount: input.amount,
          paidOn: input.paidOn,
          mode: input.mode,
          reference: input.reference,
          notes: input.notes,
          createdByUserId: ctx.userId,
        })
        .returning({ id: billingPayments.id });
      await refreshAmountPaid(tx, id);
      return payment.id;
    });
    return NextResponse.json({ ok: true, id: paymentId }, { status: 201 });
  } catch (e) {
    return billingFailure(e, "record the payment");
  }
}
