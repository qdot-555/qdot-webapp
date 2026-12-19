import { NextRequest, NextResponse } from "next/server";
import { and, desc, inArray, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import {
  billingError,
  billingFailure,
  createDocument,
  requireBillingContext,
  summaryColumns,
  toSummary,
} from "@/lib/billing/server";
import { docTypeParam, listFilter, payableSql } from "@/lib/billing/list-filter";
import { billingDocumentInputSchema } from "@/lib/billing/validation";
import { DOC_TYPE_LABEL, todayIst } from "@/lib/billing/types";

/**
 * GET /api/billing/documents — a Billing list. The filters (type, status, q,
 * from, to, fy, customerId) are read by `listFilter`.
 *
 * Alongside the rows come `counts`: how many match each tab, under the same
 * search and date filters, so the tabs can show them.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const today = todayIst();
    const { conditions, shared } = listFilter(ctx.workspaceId, new URL(req.url).searchParams, today);
    const payable = payableSql;

    const d = billingDocuments;
    const [rows, [counts]] = await Promise.all([
      db
        .select(summaryColumns)
        .from(billingDocuments)
        .where(and(...conditions))
        .orderBy(desc(billingDocuments.issueDate), desc(billingDocuments.sequence))
        .limit(500),
      db
        .select({
          all: sql<number>`COUNT(*) FILTER (WHERE ${d.status} <> 'draft')`,
          draft: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'draft')`,
          cancelled: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'cancelled')`,
          active: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'active')`,
          paid: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'active' AND ${d.amountPaid} >= ${payable})`,
          partial: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'active' AND ${d.amountPaid} > 0 AND ${d.amountPaid} < ${payable})`,
          unpaid: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'active' AND ${d.amountPaid} < ${payable})`,
          overdue: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'active' AND ${d.amountPaid} < ${payable} AND ${d.dueDate} < ${today})`,
          open: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'open')`,
          converted: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'converted')`,
          declined: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'declined')`,
          delivered: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'delivered')`,
          returned: sql<number>`COUNT(*) FILTER (WHERE ${d.status} = 'returned')`,
          toReturn: sql<number>`COUNT(*) FILTER (WHERE ${d.returnable} AND ${d.status} IN ('open', 'delivered'))`,
        })
        .from(d)
        .where(and(...shared)),
    ]);

    // If rows fit under the 500 limit, calculate matched count and due in-memory
    // without executing another expensive full-table aggregation scan.
    let matchedCount = rows.length;
    let matchedDue = 0;
    if (rows.length < 500) {
      for (const r of rows) {
        const p = Number(r.total) + Number(r.netAdjustment ?? 0);
        const paid = Number(r.amountPaid);
        const rate = Number(r.exchangeRate ?? 1) || 1;
        if (p > paid) matchedDue += (p - paid) * rate;
      }
    } else {
      const [matched] = await db
        .select({
          count: sql<number>`COUNT(*)`,
          due: sql<string>`COALESCE(SUM(GREATEST(${payable} - ${billingDocuments.amountPaid}, 0) * ${billingDocuments.exchangeRate}), 0)`,
        })
        .from(billingDocuments)
        .where(and(...conditions));
      matchedCount = Number(matched?.count ?? 0);
      matchedDue = Number(matched?.due ?? 0);
    }

    // The latest payment's mode, for the list's Mode column.
    const lastMode = new Map<string, string>();
    const invoiceIds = rows.filter((r) => Number(r.amountPaid) > 0).map((r) => r.id);
    if (invoiceIds.length > 0) {
      const pays = await db
        .select({ documentId: billingPayments.documentId, mode: billingPayments.mode })
        .from(billingPayments)
        .where(inArray(billingPayments.documentId, invoiceIds))
        .orderBy(billingPayments.paidOn, billingPayments.createdAt);
      for (const p of pays) lastMode.set(p.documentId, p.mode);
    }

    return NextResponse.json({
      ok: true,
      documents: rows.map((r) => ({ ...toSummary(r), lastPaymentMode: lastMode.get(r.id) ?? null })),
      counts: Object.fromEntries(Object.entries(counts ?? {}).map(([k, v]) => [k, Number(v)])),
      matched: { count: matchedCount, due: matchedDue.toFixed(2) },
    });
  } catch (e) {
    return billingFailure(e, "load documents");
  }
}

/** POST /api/billing/documents?type=invoice|quotation|credit_note|debit_note|delivery_challan */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot create documents.", 403);

  const type = docTypeParam(new URL(req.url).searchParams.get("type"));
  const body = await req.json().catch(() => null);
  const parsed = billingDocumentInputSchema.safeParse(body);
  if (!parsed.success) {
    return billingError(parsed.error.issues[0]?.message ?? "Invalid document", 400);
  }

  try {
    const id = await createDocument(ctx, type, parsed.data);
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (e) {
    return billingFailure(e, `create the ${DOC_TYPE_LABEL[type].toLowerCase()}`);
  }
}
