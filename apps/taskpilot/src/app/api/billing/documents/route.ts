import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, ilike, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema";
import {
  billingError,
  billingFailure,
  createDocument,
  isUuid,
  requireBillingContext,
  summaryColumns,
  toSummary,
} from "@/lib/billing/server";
import { billingDocumentInputSchema, isIsoDate } from "@/lib/billing/validation";
import { DOC_TYPE_LABEL, todayIst, type BillingDocType } from "@/lib/billing/types";

/**
 * GET /api/billing/documents
 *
 * Query parameters:
 * - type: "invoice" (default) | "quotation" | "credit_note" | "debit_note" | "delivery_challan"
 * - status: for invoices "paid" | "partial" | "unpaid" | "overdue" | "cancelled" | "draft";
 *   for quotations "open" | "converted" | "declined" | "cancelled" | "draft";
 *   for credit and debit notes "active" | "cancelled" | "draft";
 *   for delivery challans "open" | "delivered" | "returned" | "converted" | "cancelled" | "draft",
 *   or "to_return": returnable goods still out.
 *   Without one, everything but drafts.
 * - q: number, customer name, phone or GSTIN
 * - from, to: issue date range (YYYY-MM-DD)
 * - fy: financial year key, like "2026-27"
 * - customerId
 *
 * Alongside the rows come `counts`: how many match each tab, under the same
 * search and date filters, so the tabs can show them.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const params = new URL(req.url).searchParams;
    const type = docTypeParam(params.get("type"));
    const status = params.get("status");
    const q = params.get("q")?.trim();
    const from = params.get("from");
    const to = params.get("to");
    const customerId = params.get("customerId");
    const fy = params.get("fy");

    const conditions: SQL[] = [
      eq(billingDocuments.workspaceId, ctx.workspaceId),
      eq(billingDocuments.docType, type),
    ];
    if (from && isIsoDate(from)) conditions.push(gte(billingDocuments.issueDate, from));
    if (to && isIsoDate(to)) conditions.push(lte(billingDocuments.issueDate, to));
    if (fy && /^\d{4}-\d{2}$/.test(fy)) conditions.push(eq(billingDocuments.fy, fy));
    if (isUuid(customerId)) conditions.push(eq(billingDocuments.customerId, customerId));
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conditions.push(
        or(
          ilike(billingDocuments.number, like),
          sql`${billingDocuments.customer}->>'name' ILIKE ${like}`,
          sql`${billingDocuments.customer}->>'gstin' ILIKE ${like}`,
          sql`${billingDocuments.customer}->>'phone' ILIKE ${like}`
        )!
      );
    }

    const today = todayIst();
    const payable = sql`(${billingDocuments.total} + ${billingDocuments.netAdjustment})`;
    // Before the status narrows them: the tab counts are over the same set.
    const shared = [...conditions];

    if (!status) {
      conditions.push(ne(billingDocuments.status, "draft"));
    } else if (status === "draft") {
      conditions.push(eq(billingDocuments.status, "draft"));
    } else {
      if (type === "delivery_challan" && status === "to_return") {
        conditions.push(eq(billingDocuments.returnable, true));
        conditions.push(inArray(billingDocuments.status, ["open", "delivered"]));
      } else if (type !== "invoice") {
        conditions.push(eq(billingDocuments.status, status));
      } else if (status === "cancelled") {
        conditions.push(eq(billingDocuments.status, "cancelled"));
      } else {
        conditions.push(eq(billingDocuments.status, "active"));
        if (status === "paid") {
          conditions.push(sql`${billingDocuments.amountPaid} >= ${payable}`);
        } else if (status === "partial") {
          conditions.push(
            sql`${billingDocuments.amountPaid} > 0 AND ${billingDocuments.amountPaid} < ${payable}`
          );
        } else if (status === "unpaid") {
          conditions.push(sql`${billingDocuments.amountPaid} < ${payable}`);
        } else if (status === "overdue") {
          conditions.push(
            sql`${billingDocuments.amountPaid} < ${payable} AND ${billingDocuments.dueDate} < ${today}`
          );
        }
      }
    }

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

function docTypeParam(value: string | null): BillingDocType {
  return value === "quotation" || value === "credit_note" || value === "debit_note" || value === "delivery_challan"
    ? value
    : "invoice";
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
