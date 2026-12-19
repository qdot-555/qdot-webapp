/**
 * Reads a Billing list's documents, with their item lines and payments, as
 * register rows. Same filters as the list on screen. Server only.
 */

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocumentLines, billingDocuments, billingPayments } from "@/db/schema";
import { toPaise } from "../calc";
import { loadCompany } from "../company";
import { listFilter } from "../list-filter";
import type { BillingCharge, PartySnapshot } from "../types";
import type { RegisterMeta, RegisterRow } from "./register-model";

/** More bills than this would not fit one request; the list asks for a shorter period. */
export const MAX_REGISTER_ROWS = 5000;

const TAB_WORD: Record<string, string> = {
  paid: "Paid",
  partial: "Partly paid",
  unpaid: "Pending",
  overdue: "Overdue",
  cancelled: "Cancelled",
  draft: "Drafts",
  active: "Issued",
  open: "Open",
  converted: "Converted",
  declined: "Declined",
};

/** "29-11-2026 01:14", India time. */
/** "29-11-2026 01:14", in India. */
export function istNow(at: Date): string {
  const ist = new Date(at.getTime() + 330 * 60_000).toISOString();
  return `${ist.slice(8, 10)}-${ist.slice(5, 7)}-${ist.slice(0, 4)} ${ist.slice(11, 16)}`;
}

/**
 * Shipping, packing and other charges as item rows, so the item-wise sheet adds
 * up to the bills. Each is taxed like a line, on its value after its share of
 * the extra discount.
 */
export function chargeLines(raw: unknown): RegisterRow["lines"] {
  if (!Array.isArray(raw)) return [];
  return (raw as BillingCharge[]).map((c) => {
    const amount = toPaise(c.amount);
    const taxable = toPaise(c.taxableValue ?? c.amount);
    return {
      name: c.name,
      hsn: "",
      quantity: 1,
      unit: "",
      rate: amount,
      discount: Math.max(amount - taxable, 0),
      taxable,
      taxRate: Number(c.taxRate) || 0,
      cgst: toPaise(c.cgst ?? "0"),
      sgst: toPaise(c.sgst ?? "0"),
      igst: toPaise(c.igst ?? "0"),
      cess: 0,
      total: toPaise(c.total ?? "0"),
      charge: true,
    };
  });
}

export async function loadRegister(
  scope: { orgId: string; workspaceId: string },
  params: URLSearchParams,
  now: Date = new Date()
): Promise<{ rows: RegisterRow[]; meta: RegisterMeta } | { error: string }> {
  const { type, conditions } = listFilter(scope.workspaceId, params);
  const d = billingDocuments;
  const [docs, company] = await Promise.all([
    db
      .select({
        id: d.id,
        docType: d.docType,
        number: d.number,
        status: d.status,
        issueDate: d.issueDate,
        dueDate: d.dueDate,
        customer: d.customer,
        placeOfSupply: d.placeOfSupply,
        reference: d.reference,
        taxableTotal: d.taxableTotal,
        cgstTotal: d.cgstTotal,
        sgstTotal: d.sgstTotal,
        igstTotal: d.igstTotal,
        cessTotal: d.cessTotal,
        roundOff: d.roundOff,
        total: d.total,
        netAdjustment: d.netAdjustment,
        amountPaid: d.amountPaid,
        expenses: d.expenses,
        charges: d.charges,
        adjustsDocumentId: d.adjustsDocumentId,
      })
      .from(d)
      .where(and(...conditions))
      .orderBy(asc(d.issueDate), asc(d.sequence), asc(d.createdAt))
      .limit(MAX_REGISTER_ROWS + 1),
    loadCompany(scope.orgId),
  ]);
  if (docs.length > MAX_REGISTER_ROWS) {
    return { error: `There are more than ${MAX_REGISTER_ROWS} bills in this list. Pick a shorter period.` };
  }

  const ids = docs.map((r) => r.id);
  const adjustedIds = [...new Set(docs.map((r) => r.adjustsDocumentId).filter((v): v is string => !!v))];
  const [lines, pays, adjusted] = ids.length
    ? await Promise.all([
        db
          .select()
          .from(billingDocumentLines)
          .where(inArray(billingDocumentLines.documentId, ids))
          .orderBy(asc(billingDocumentLines.documentId), asc(billingDocumentLines.position)),
        db
          .select({ documentId: billingPayments.documentId, mode: billingPayments.mode })
          .from(billingPayments)
          .where(inArray(billingPayments.documentId, ids))
          .orderBy(asc(billingPayments.paidOn), asc(billingPayments.createdAt)),
        adjustedIds.length
          ? db
              .select({ id: d.id, number: d.number })
              .from(d)
              .where(and(eq(d.workspaceId, scope.workspaceId), inArray(d.id, adjustedIds)))
          : Promise.resolve([]),
      ])
    : [[], [], []];

  const linesOf = new Map<string, RegisterRow["lines"]>();
  for (const l of lines) {
    const list = linesOf.get(l.documentId) ?? [];
    list.push({
      name: l.name,
      hsn: l.hsn ?? "",
      quantity: Number(l.quantity),
      unit: l.unit ?? "",
      rate: toPaise(l.unitPrice),
      discount: toPaise(l.discountAmount ?? "0"),
      taxable: toPaise(l.taxableValue),
      taxRate: Number(l.taxRate),
      cgst: toPaise(l.cgst),
      sgst: toPaise(l.sgst),
      igst: toPaise(l.igst),
      cess: toPaise(l.cess ?? "0"),
      total: toPaise(l.total),
    });
    linesOf.set(l.documentId, list);
  }
  const modesOf = new Map<string, string[]>();
  for (const p of pays) {
    const list = modesOf.get(p.documentId) ?? [];
    if (!list.includes(p.mode)) list.push(p.mode);
    modesOf.set(p.documentId, list);
  }
  const numberOf = new Map(adjusted.map((a) => [a.id, a.number]));

  const rows: RegisterRow[] = docs.map((r) => {
    const c = r.customer as PartySnapshot;
    return {
      id: r.id,
      docType: r.docType as RegisterRow["docType"],
      number: r.number,
      status: r.status,
      issueDate: r.issueDate,
      dueDate: r.dueDate,
      customer: { name: c?.name ?? "", gstin: c?.gstin ?? null, phone: c?.phone ?? null },
      placeOfSupply: r.placeOfSupply,
      against: r.adjustsDocumentId ? (numberOf.get(r.adjustsDocumentId) ?? null) : null,
      reference: r.reference,
      taxable: toPaise(r.taxableTotal),
      cgst: toPaise(r.cgstTotal),
      sgst: toPaise(r.sgstTotal),
      igst: toPaise(r.igstTotal),
      cess: toPaise(r.cessTotal ?? "0"),
      roundOff: toPaise(r.roundOff ?? "0"),
      total: toPaise(r.total),
      payable: toPaise(r.total) + toPaise(r.netAdjustment ?? "0"),
      paid: toPaise(r.amountPaid),
      modes: modesOf.get(r.id) ?? [],
      expenses: expensesPaise(r.expenses),
      lines: [...(linesOf.get(r.id) ?? []), ...chargeLines(r.charges)],
    };
  });

  const status = params.get("status");
  const q = params.get("q")?.trim();
  const filters = [
    ...(status && TAB_WORD[status] ? [`${TAB_WORD[status]} only`] : []),
    ...(q ? [`Matching "${q}"`] : []),
  ];
  const fy = params.get("fy");
  const from = params.get("from") || (fy && /^\d{4}-\d{2}$/.test(fy) ? `${fy.slice(0, 4)}-04-01` : null);
  const to = params.get("to") || (fy && /^\d{4}-\d{2}$/.test(fy) ? `${Number(fy.slice(0, 4)) + 1}-03-31` : null);
  const primary = company.registrations.find((x) => x.id === null) ?? company.registrations[0];

  return {
    rows,
    meta: {
      type,
      company: company.profile?.companyName || company.orgName,
      gstin: primary?.gstin ?? null,
      from,
      to,
      filters,
      generatedAt: istNow(now),
    },
  };
}

/** The invoice's non-GST expenses (Rule 33 disbursements), summed in paise. */
function expensesPaise(value: unknown): number {
  if (!Array.isArray(value)) return 0;
  return value.reduce((sum: number, e) => sum + toPaise(String((e as { amount?: unknown })?.amount ?? "0")), 0);
}
