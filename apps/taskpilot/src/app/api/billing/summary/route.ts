import { NextResponse } from "next/server";
import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import { toIndianFy } from "@/lib/fy/indian";
import { billingFailure, requireBillingContext, summaryColumns, toSummary } from "@/lib/billing/server";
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

    const active = and(
      eq(billingDocuments.workspaceId, ctx.workspaceId),
      eq(billingDocuments.docType, "invoice"),
      eq(billingDocuments.status, "active")
    );

    const [[totals], [received], [openQuotes], recent] = await Promise.all([
      db
        .select({
          salesFy: sql<string>`COALESCE(SUM(${billingDocuments.total}) FILTER (WHERE ${inFy}), 0)`,
          salesMonth: sql<string>`COALESCE(SUM(${billingDocuments.total}) FILTER (WHERE ${inMonth}), 0)`,
          taxFy: sql<string>`COALESCE(SUM(${billingDocuments.taxTotal}) FILTER (WHERE ${inFy}), 0)`,
          invoicesFy: sql<number>`COUNT(*) FILTER (WHERE ${inFy})::int`,
          outstanding: sql<string>`COALESCE(SUM(${billingDocuments.total} - ${billingDocuments.amountPaid}), 0)`,
          overdue: sql<string>`COALESCE(SUM(${billingDocuments.total} - ${billingDocuments.amountPaid}) FILTER (WHERE ${billingDocuments.dueDate} < ${today}), 0)`,
          overdueCount: sql<number>`COUNT(*) FILTER (WHERE ${billingDocuments.dueDate} < ${today} AND ${billingDocuments.amountPaid} < ${billingDocuments.total})::int`,
        })
        .from(billingDocuments)
        .where(active),
      db
        .select({
          receivedFy: sql<string>`COALESCE(SUM(${billingPayments.amount}), 0)`,
        })
        .from(billingPayments)
        .where(
          and(eq(billingPayments.workspaceId, ctx.workspaceId), gte(billingPayments.paidOn, fyStart))
        ),
      db
        .select({
          count: sql<number>`COUNT(*)::int`,
          value: sql<string>`COALESCE(SUM(${billingDocuments.total}), 0)`,
        })
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, "quotation"),
            eq(billingDocuments.status, "open")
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
        .orderBy(desc(billingDocuments.createdAt))
        .limit(8),
    ]);

    return NextResponse.json({
      ok: true,
      fy: fy.key,
      summary: {
        salesFy: String(totals.salesFy),
        salesMonth: String(totals.salesMonth),
        taxFy: String(totals.taxFy),
        invoicesFy: Number(totals.invoicesFy),
        outstanding: String(totals.outstanding),
        overdue: String(totals.overdue),
        overdueCount: Number(totals.overdueCount),
        receivedFy: String(received.receivedFy),
        openQuotations: Number(openQuotes.count),
        openQuotationValue: String(openQuotes.value),
      },
      recent: recent.map(toSummary),
    });
  } catch (e) {
    return billingFailure(e, "load the billing summary");
  }
}
