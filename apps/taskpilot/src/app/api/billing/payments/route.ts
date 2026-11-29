import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import { billingFailure, requireBillingContext, toPayment } from "@/lib/billing/server";
import { isIsoDate } from "@/lib/billing/validation";

/**
 * GET /api/billing/payments?from=&to=&mode=
 * Payments received, newest first, each with the invoice it was against.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const params = new URL(req.url).searchParams;
    const from = params.get("from");
    const to = params.get("to");
    const mode = params.get("mode");

    const conditions: SQL[] = [eq(billingPayments.workspaceId, ctx.workspaceId)];
    if (from && isIsoDate(from)) conditions.push(gte(billingPayments.paidOn, from));
    if (to && isIsoDate(to)) conditions.push(lte(billingPayments.paidOn, to));
    if (mode) conditions.push(eq(billingPayments.mode, mode));

    const rows = await db
      .select({
        payment: billingPayments,
        number: billingDocuments.number,
        customer: billingDocuments.customer,
        currency: billingDocuments.currency,
        exchangeRate: billingDocuments.exchangeRate,
      })
      .from(billingPayments)
      .innerJoin(billingDocuments, eq(billingDocuments.id, billingPayments.documentId))
      .where(and(...conditions))
      .orderBy(desc(billingPayments.paidOn), desc(billingPayments.createdAt))
      .limit(500);

    return NextResponse.json({
      ok: true,
      payments: rows.map((r) => ({
        ...toPayment(r.payment),
        documentNumber: r.number,
        customerName: (r.customer as { name?: string } | null)?.name ?? "",
        currency: r.currency || "INR",
        exchangeRate: r.exchangeRate ? String(r.exchangeRate) : "1",
      })),
    });
  } catch (e) {
    return billingFailure(e, "load payments");
  }
}
