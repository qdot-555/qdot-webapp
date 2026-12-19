/**
 * Which documents a Billing list shows, read from its query string. The list,
 * its report download and its bulk PDF download all go through here, so each
 * covers exactly the documents on screen. Server only.
 *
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
 */

import { eq, gte, ilike, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { billingDocuments } from "@/db/schema";
import { isUuid } from "./server";
import { todayIst, type BillingDocType } from "./types";
import { isIsoDate } from "./validation";

export function docTypeParam(value: string | null): BillingDocType {
  return value === "quotation" || value === "credit_note" || value === "debit_note" || value === "delivery_challan"
    ? value
    : "invoice";
}

/** What a document can be paid up to: its total and any notes against it. */
export const payableSql = sql`(${billingDocuments.total} + ${billingDocuments.netAdjustment})`;

export interface ListFilter {
  type: BillingDocType;
  /** Every filter: what the list shows. */
  conditions: SQL[];
  /** All but the status tab: what the tab counts are over. */
  shared: SQL[];
}

export function listFilter(workspaceId: string, params: URLSearchParams, today: string = todayIst()): ListFilter {
  const type = docTypeParam(params.get("type"));
  const status = params.get("status");
  const q = params.get("q")?.trim();
  const from = params.get("from");
  const to = params.get("to");
  const customerId = params.get("customerId");
  const fy = params.get("fy");
  const d = billingDocuments;

  const shared: SQL[] = [eq(d.workspaceId, workspaceId), eq(d.docType, type)];
  if (from && isIsoDate(from)) shared.push(gte(d.issueDate, from));
  if (to && isIsoDate(to)) shared.push(lte(d.issueDate, to));
  if (fy && /^\d{4}-\d{2}$/.test(fy)) shared.push(eq(d.fy, fy));
  if (isUuid(customerId)) shared.push(eq(d.customerId, customerId));
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    shared.push(
      or(
        ilike(d.number, like),
        sql`${d.customer}->>'name' ILIKE ${like}`,
        sql`${d.customer}->>'gstin' ILIKE ${like}`,
        sql`${d.customer}->>'phone' ILIKE ${like}`
      )!
    );
  }

  const conditions = [...shared];
  if (!status) {
    conditions.push(ne(d.status, "draft"));
  } else if (type === "delivery_challan" && status === "to_return") {
    conditions.push(eq(d.returnable, true));
    conditions.push(inArray(d.status, ["open", "delivered"]));
  } else if (status === "draft" || type !== "invoice" || status === "cancelled") {
    conditions.push(eq(d.status, status));
  } else {
    conditions.push(eq(d.status, "active"));
    if (status === "paid") conditions.push(sql`${d.amountPaid} >= ${payableSql}`);
    else if (status === "partial") conditions.push(sql`${d.amountPaid} > 0 AND ${d.amountPaid} < ${payableSql}`);
    else if (status === "unpaid") conditions.push(sql`${d.amountPaid} < ${payableSql}`);
    else if (status === "overdue") conditions.push(sql`${d.amountPaid} < ${payableSql} AND ${d.dueDate} < ${today}`);
  }
  return { type, conditions, shared };
}
