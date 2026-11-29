import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import { toIndianFy } from "@/lib/fy/indian";
import { billingFailure, requireBillingContext, summaryColumns, toSummary } from "@/lib/billing/server";
import { CHALLAN_TYPES, CHALLAN_TYPE_INFO } from "@/lib/billing/challan";
import { todayIst } from "@/lib/billing/types";

/**
 * GET /api/billing/summary
 * Dashboard figures for the current financial year, plus what is outstanding
 * across all years (money owed does not stop being owed on 1 April).
 *
 * Drafts count nowhere: the totals take active invoices only, a draft cannot
 * take a payment, and the recent list leaves them out.
 */
export async function GET() {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const today = todayIst();
    const fy = toIndianFy(new Date(`${today}T12:00:00+05:30`));
    const monthStart = `${today.slice(0, 7)}-01`;
    const fyStart = `${fy.key.slice(0, 4)}-04-01`;
    // Documents dated into next year belong to next year's figures.
    const fyEnd = `${Number(fy.key.slice(0, 4)) + 1}-04-01`;
    const inFy = sql`${billingDocuments.issueDate} >= ${fyStart} AND ${billingDocuments.issueDate} < ${fyEnd}`;
    const inMonth = sql`${billingDocuments.issueDate} >= ${monthStart} AND ${billingDocuments.issueDate} < (${monthStart}::date + interval '1 month')`;

    // What an invoice comes to once its credit and debit notes are counted, in
    // document currency for payment comparison and converted to INR for totals.
    const payableDoc = sql`(${billingDocuments.total} + ${billingDocuments.netAdjustment})`;
    const payableInr = sql`(${payableDoc} * ${billingDocuments.exchangeRate})`;
    const owedInr = sql`(GREATEST(${payableDoc} - ${billingDocuments.amountPaid}, 0) * ${billingDocuments.exchangeRate})`;
    const active = and(
      eq(billingDocuments.workspaceId, ctx.workspaceId),
      eq(billingDocuments.docType, "invoice"),
      eq(billingDocuments.status, "active")
    );

    const invoiceableTypes = CHALLAN_TYPES.filter((t) => CHALLAN_TYPE_INFO[t].invoiceable);
    const [[totals], [gst], [received], [openQuotes], [challans], recent] = await Promise.all([
      db
        .select({
          salesFy: sql<string>`COALESCE(SUM(${payableInr}) FILTER (WHERE ${inFy}), 0)`,
          salesMonth: sql<string>`COALESCE(SUM(${payableInr}) FILTER (WHERE ${inMonth}), 0)`,
          invoicesFy: sql<number>`COUNT(*) FILTER (WHERE ${inFy})::int`,
          outstanding: sql<string>`COALESCE(SUM(${owedInr}), 0)`,
          overdue: sql<string>`COALESCE(SUM(${owedInr}) FILTER (WHERE ${billingDocuments.dueDate} < ${today}), 0)`,
          overdueCount: sql<number>`COUNT(*) FILTER (WHERE ${billingDocuments.dueDate} < ${today} AND ${billingDocuments.amountPaid} < ${payableDoc})::int`,
        })
        .from(billingDocuments)
        .where(active),
      // GST the seller charged this year: notes move it, and reverse-charge
      // tax is the buyer's to pay, so it is left out.
      db
        .select({
          taxFy: sql<string>`COALESCE(SUM(CASE WHEN ${billingDocuments.docType} = 'credit_note' THEN -${billingDocuments.taxTotal} * ${billingDocuments.exchangeRate} ELSE ${billingDocuments.taxTotal} * ${billingDocuments.exchangeRate} END), 0)`,
        })
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            inArray(billingDocuments.docType, ["invoice", "credit_note", "debit_note"]),
            eq(billingDocuments.status, "active"),
            ne(billingDocuments.supplyType, "reverse_charge"),
            inFy
          )
        ),
      db
        .select({
          receivedFy: sql<string>`COALESCE(SUM(${billingPayments.amount} * ${billingDocuments.exchangeRate}), 0)`,
        })
        .from(billingPayments)
        .innerJoin(billingDocuments, eq(billingDocuments.id, billingPayments.documentId))
        .where(
          and(eq(billingPayments.workspaceId, ctx.workspaceId), gte(billingPayments.paidOn, fyStart))
        ),
      db
        .select({
          count: sql<number>`COUNT(*)::int`,
          value: sql<string>`COALESCE(SUM(${billingDocuments.total} * ${billingDocuments.exchangeRate}), 0)`,
        })
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, "quotation"),
            eq(billingDocuments.status, "open")
          )
        ),
      // Challans still out: goods on the way, goods to come back, and goods delivered on a sale awaiting its invoice.
      db
        .select({
          open: sql<number>`COUNT(*)::int`,
          toReturn: sql<number>`COUNT(*) FILTER (WHERE ${billingDocuments.returnable})::int`,
          returnOverdue: sql<number>`COUNT(*) FILTER (WHERE ${billingDocuments.returnable} AND ${billingDocuments.dueDate} < ${today})::int`,
          toInvoice: sql<number>`COUNT(*) FILTER (WHERE ${billingDocuments.status} = 'delivered' AND ${inArray(billingDocuments.challanType, invoiceableTypes)})::int`,
        })
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, "delivery_challan"),
            inArray(billingDocuments.status, ["open", "delivered"])
          )
        ),
      db
        .select(summaryColumns)
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, "invoice"),
            // A draft is not a sale yet; it has its own list.
            ne(billingDocuments.status, "draft")
          )
        )
        .orderBy(desc(billingDocuments.issueDate), desc(billingDocuments.sequence))
        .limit(8),
    ]);

    return NextResponse.json({
      ok: true,
      fy: fy.key,
      summary: {
        salesFy: String(totals.salesFy),
        salesMonth: String(totals.salesMonth),
        taxFy: String(gst.taxFy),
        invoicesFy: Number(totals.invoicesFy),
        outstanding: String(totals.outstanding),
        overdue: String(totals.overdue),
        overdueCount: Number(totals.overdueCount),
        receivedFy: String(received.receivedFy),
        openQuotations: Number(openQuotes.count),
        openQuotationValue: String(openQuotes.value),
        openChallans: Number(challans?.open ?? 0),
        challansToReturn: Number(challans?.toReturn ?? 0),
        challansReturnOverdue: Number(challans?.returnOverdue ?? 0),
        challansToInvoice: Number(challans?.toInvoice ?? 0),
      },
      recent: recent.map(toSummary),
    });
  } catch (e) {
    return billingFailure(e, "load the billing summary");
  }
}
