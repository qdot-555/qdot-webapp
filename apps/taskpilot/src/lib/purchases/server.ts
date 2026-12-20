/**
 * Purchases in the database: bills, their lines and payments to suppliers.
 * Every read and write is scoped to the caller's workspace. Server only.
 */

import { and, asc, between, desc, eq, gte, ilike, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/data/store";
import { purchaseBillLines, purchaseBills, purchasePayments, vendors } from "@/db/schema";
import { formatPaise, toPaise } from "@/lib/billing/calc";
import type { GstTreatment } from "@/lib/billing/types";
import { loadCompany } from "@/lib/billing/company";
import { fyOf } from "@/lib/billing/numbering";
import { NextResponse } from "next/server";
import { computePurchase } from "./compute";
import type { PurchaseForReturn } from "./itc";
import { entryToPurchase, type BookBill, type Gstr2Entry } from "./gstr2b";
import {
  fpOf,
  type ItcChoice,
  type PurchaseBill,
  type PurchaseBillSummary,
  type PurchaseKind,
  type PurchaseStatus,
  type PurchaseSupplyType,
  type VendorSnapshot,
} from "./types";
import { purchaseInputSchema, type PurchaseInput, type PurchasePaymentInput } from "./validation";

export interface PurchaseScope {
  userId: string;
  orgId: string;
  workspaceId: string;
}

/** A mistake in what was sent: shown to the user as it is. */
export class PurchaseInputError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

export function purchaseFailure(e: unknown, what: string) {
  if (e instanceof PurchaseInputError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
  const code = (e as { code?: string })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") {
    return NextResponse.json(
      { ok: false, error: "This supplier's bill number is already entered for this year. Open that bill instead." },
      { status: 409 }
    );
  }
  console.error(`Purchases: ${what} failed:`, e);
  return NextResponse.json({ ok: false, error: `Could not ${what}. Please try again.` }, { status: 500 });
}

const p = purchaseBills;

const summaryColumns = {
  id: p.id,
  kind: p.kind,
  status: p.status,
  vendorId: p.vendorId,
  vendor: p.vendor,
  billNumber: p.billNumber,
  billDate: p.billDate,
  dueDate: p.dueDate,
  gstin: p.gstin,
  reverseCharge: p.reverseCharge,
  supplyType: p.supplyType,
  itc: p.itc,
  itcPeriod: p.itcPeriod,
  taxableTotal: p.taxableTotal,
  cgstTotal: p.cgstTotal,
  sgstTotal: p.sgstTotal,
  igstTotal: p.igstTotal,
  cessTotal: p.cessTotal,
  total: p.total,
  amountPaid: p.amountPaid,
};

type SummaryRow = Pick<typeof purchaseBills.$inferSelect, keyof typeof summaryColumns>;

function toSummary(r: SummaryRow): PurchaseBillSummary {
  return {
    ...r,
    kind: r.kind as PurchaseKind,
    status: r.status as PurchaseStatus,
    vendor: r.vendor as VendorSnapshot,
    supplyType: r.supplyType as PurchaseSupplyType,
    itc: r.itc as ItcChoice,
  };
}

/** "unpaid" and "overdue" are bills with something left to pay. */
const balanceSql = sql`(${p.total} - ${p.amountPaid})`;

export interface PurchaseListResult {
  bills: PurchaseBillSummary[];
  counts: Record<"all" | "unpaid" | "paid" | "draft" | "cancelled", number>;
  totals: { total: string; due: string; itc: string };
}

/**
 * GET filters: kind (bill | credit_note | debit_note | all), status (unpaid |
 * overdue | paid | draft | cancelled), q (bill number, supplier name or GSTIN),
 * from, to (bill date), fy, vendorId.
 */
export async function listPurchases(
  scope: PurchaseScope,
  params: URLSearchParams,
  today: string
): Promise<PurchaseListResult> {
  const shared: SQL[] = [eq(p.workspaceId, scope.workspaceId)];
  const kind = params.get("kind");
  if (kind === "bill" || kind === "credit_note" || kind === "debit_note") shared.push(eq(p.kind, kind));
  const from = params.get("from");
  const to = params.get("to");
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) shared.push(gte(p.billDate, from));
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) shared.push(lte(p.billDate, to));
  const fy = params.get("fy");
  if (fy && /^\d{4}-\d{2}$/.test(fy)) shared.push(eq(p.fy, fy));
  const vendorId = params.get("vendorId");
  if (vendorId && /^[0-9a-f-]{36}$/i.test(vendorId)) shared.push(eq(p.vendorId, vendorId));
  const q = params.get("q")?.trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    shared.push(
      or(ilike(p.billNumber, like), sql`${p.vendor}->>'name' ILIKE ${like}`, sql`${p.vendor}->>'gstin' ILIKE ${like}`)!
    );
  }

  const conditions = [...shared];
  const status = params.get("status");
  if (status === "draft" || status === "cancelled") conditions.push(eq(p.status, status));
  else {
    conditions.push(eq(p.status, "active"));
    // ISD credit owes nothing to anyone: it is never "paid".
    if (status === "paid") conditions.push(eq(p.kind, "bill"), sql`${balanceSql} <= 0`, sql`${p.supplyType} <> 'isd'`);
    if (status === "unpaid") conditions.push(eq(p.kind, "bill"), sql`${balanceSql} > 0`);
    if (status === "overdue") conditions.push(eq(p.kind, "bill"), sql`${balanceSql} > 0 AND ${p.dueDate} < ${today}`);
  }

  const [rows, [agg], [sums]] = await Promise.all([
    db
      .select(summaryColumns)
      .from(p)
      .where(and(...conditions))
      .orderBy(desc(p.billDate), desc(p.createdAt))
      .limit(500),
    db
      .select({
        all: sql<number>`count(*) filter (where ${p.status} = 'active')::int`,
        unpaid: sql<number>`count(*) filter (where ${p.status} = 'active' and ${p.kind} = 'bill' and ${balanceSql} > 0)::int`,
        paid: sql<number>`count(*) filter (where ${p.status} = 'active' and ${p.kind} = 'bill' and ${balanceSql} <= 0 and ${p.supplyType} <> 'isd')::int`,
        draft: sql<number>`count(*) filter (where ${p.status} = 'draft')::int`,
        cancelled: sql<number>`count(*) filter (where ${p.status} = 'cancelled')::int`,
      })
      .from(p)
      .where(and(...shared)),
    // Over every bill the filters pick, not just the rows shown.
    db
      .select({
        total: sql<string>`coalesce(sum(case when ${p.kind} = 'credit_note' then -${p.total} else ${p.total} end), 0)::text`,
        due: sql<string>`coalesce(sum(greatest(${balanceSql}, 0)) filter (where ${p.kind} = 'bill'), 0)::text`,
        itc: sql<string>`coalesce(sum((${p.igstTotal} + ${p.cgstTotal} + ${p.sgstTotal} + ${p.cessTotal}) * case when ${p.kind} = 'credit_note' then -1 else 1 end) filter (where ${p.itc} = 'eligible'), 0)::text`,
      })
      .from(p)
      .where(and(...conditions, eq(p.status, "active"))),
  ]);

  const money = (v: string | null | undefined) => {
    const n = Number(v ?? 0);
    return formatPaise(Math.round((Number.isFinite(n) ? n : 0) * 100));
  };
  return {
    bills: rows.map(toSummary),
    counts: agg,
    totals: { total: money(sums?.total), due: money(sums?.due), itc: money(sums?.itc) },
  };
}

export async function getPurchase(scope: PurchaseScope, id: string): Promise<PurchaseBill | null> {
  const [row] = await db
    .select()
    .from(p)
    .where(and(eq(p.id, id), eq(p.workspaceId, scope.workspaceId)))
    .limit(1);
  if (!row) return null;
  const [lines, payments] = await Promise.all([
    db.select().from(purchaseBillLines).where(eq(purchaseBillLines.billId, id)).orderBy(asc(purchaseBillLines.position)),
    db
      .select()
      .from(purchasePayments)
      .where(eq(purchasePayments.billId, id))
      .orderBy(asc(purchasePayments.paidOn), asc(purchasePayments.createdAt)),
  ]);
  return {
    ...toSummary(row),
    fy: row.fy,
    placeOfSupply: row.placeOfSupply,
    isInterstate: row.isInterstate,
    adjustsBillId: row.adjustsBillId,
    roundOff: row.roundOff,
    notes: row.notes,
    lines: lines.map((l) => ({
      name: l.name,
      hsn: l.hsn,
      unit: l.unit,
      quantity: String(Number(l.quantity)),
      unitPrice: l.unitPrice,
      priceIncludesTax: l.priceIncludesTax,
      discountPercent: String(Number(l.discountPercent)),
      discountAmount: l.discountAmount,
      taxableValue: l.taxableValue,
      taxRate: String(Number(l.taxRate)),
      cessRate: String(Number(l.cessRate)),
      cgst: l.cgst,
      sgst: l.sgst,
      igst: l.igst,
      cess: l.cess,
      total: l.total,
      gstTreatment: (l.gstTreatment as GstTreatment | null) ?? null,
    })),
    payments: payments.map((x) => ({
      id: x.id,
      amount: x.amount,
      paidOn: x.paidOn,
      mode: x.mode,
      reference: x.reference,
      notes: x.notes,
    })),
  };
}

/** Checks what the input points at, and works out the row to save. */
async function prepare(scope: PurchaseScope, input: PurchaseInput, exceptId?: string) {
  const company = await loadCompany(scope.orgId);
  const ours = company.registrations.flatMap((r) => (r.gstin ? [r.gstin.toUpperCase()] : []));
  if (input.gstin && !ours.includes(input.gstin)) {
    throw new PurchaseInputError("Pick one of your own GSTINs: the one the supplier billed.");
  }
  if (input.vendorId) {
    const [v] = await db
      .select({ id: vendors.id })
      .from(vendors)
      .where(and(eq(vendors.id, input.vendorId), eq(vendors.orgId, scope.orgId)))
      .limit(1);
    if (!v) throw new PurchaseInputError("That supplier was not found. Pick it again.");
  }
  if (input.adjustsBillId) {
    if (input.adjustsBillId === exceptId) throw new PurchaseInputError("A note cannot be against itself.");
    const [bill] = await db
      .select({ id: p.id, kind: p.kind })
      .from(p)
      .where(and(eq(p.id, input.adjustsBillId), eq(p.workspaceId, scope.workspaceId), eq(p.status, "active")))
      .limit(1);
    if (!bill || bill.kind !== "bill") throw new PurchaseInputError("Pick the purchase bill this note is against.");
  }

  const computed = computePurchase(input);
  const values = {
    kind: input.kind,
    status: input.status,
    vendorId: input.vendorId,
    vendor: input.vendor satisfies VendorSnapshot,
    billNumber: input.billNumber,
    billDate: input.billDate,
    dueDate: input.dueDate,
    fy: fyOf(input.billDate),
    gstin: input.gstin,
    placeOfSupply: input.placeOfSupply,
    isInterstate: computed.isInterstate,
    reverseCharge: input.reverseCharge,
    supplyType: input.supplyType,
    itc: input.itc,
    itcPeriod: input.itcPeriod ?? fpOf(input.billDate),
    adjustsBillId: input.kind === "bill" ? null : input.adjustsBillId,
    ...computed.totals,
    notes: input.notes,
  };
  const lines = computed.lines.map((l, i) => ({ ...l, position: i }));
  return { values, lines };
}

export async function createPurchase(scope: PurchaseScope, input: PurchaseInput): Promise<{ id: string }> {
  const { values, lines } = await prepare(scope, input);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(p)
      .values({ ...values, orgId: scope.orgId, workspaceId: scope.workspaceId, createdByUserId: scope.userId })
      .returning({ id: p.id });
    await tx.insert(purchaseBillLines).values(lines.map((l) => ({ ...l, billId: row.id })));
    return { id: row.id };
  });
}

export async function updatePurchase(scope: PurchaseScope, id: string, input: PurchaseInput): Promise<void> {
  const { values, lines } = await prepare(scope, input, id);
  await db.transaction(async (tx) => {
    // Locked, so a payment or a cancel at the same moment waits and then
    // sees the new total, and this edit sees theirs.
    const [current] = await tx
      .select({ status: p.status, kind: p.kind, amountPaid: p.amountPaid })
      .from(p)
      .where(and(eq(p.id, id), eq(p.workspaceId, scope.workspaceId)))
      .for("update");
    if (!current) throw new PurchaseInputError("That bill was not found.", 404);
    if (current.status === "cancelled") throw new PurchaseInputError("A cancelled bill cannot be edited.");
    if (current.status === "active" && input.status === "draft") {
      throw new PurchaseInputError("A saved bill cannot go back to a draft.");
    }
    if (toPaise(current.amountPaid) > toPaise(values.total)) {
      throw new PurchaseInputError("More has been paid on this bill than its new total. Remove a payment first.");
    }
    if (toPaise(current.amountPaid) > 0 && values.kind !== "bill") {
      throw new PurchaseInputError("A bill with payments cannot be changed into a note.");
    }
    if (current.kind === "bill" && values.kind !== "bill") {
      const [note] = await tx
        .select({ id: p.id })
        .from(p)
        .where(and(eq(p.adjustsBillId, id), eq(p.workspaceId, scope.workspaceId), ne(p.status, "cancelled")))
        .limit(1);
      if (note) throw new PurchaseInputError("Credit or debit notes are recorded against this bill, so it cannot become a note.");
    }
    await tx
      .update(p)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(p.id, id), eq(p.workspaceId, scope.workspaceId)));
    await tx.delete(purchaseBillLines).where(eq(purchaseBillLines.billId, id));
    await tx.insert(purchaseBillLines).values(lines.map((l) => ({ ...l, billId: id })));
  });
}

/** A draft is deleted; a saved bill is cancelled, once nothing is paid on it. */
export async function removePurchase(scope: PurchaseScope, id: string): Promise<"deleted" | "cancelled"> {
  return db.transaction(async (tx) => {
    // Locked, so a payment cannot land between the check and the cancel.
    const [current] = await tx
      .select({ status: p.status, amountPaid: p.amountPaid })
      .from(p)
      .where(and(eq(p.id, id), eq(p.workspaceId, scope.workspaceId)))
      .for("update");
    if (!current) throw new PurchaseInputError("That bill was not found.", 404);
    if (current.status === "draft") {
      await tx.delete(p).where(and(eq(p.id, id), eq(p.workspaceId, scope.workspaceId)));
      return "deleted" as const;
    }
    if (current.status === "cancelled") return "cancelled" as const;
    if (toPaise(current.amountPaid) > 0) {
      throw new PurchaseInputError("Remove the payments on this bill before cancelling it.");
    }
    const [note] = await tx
      .select({ id: p.id })
      .from(p)
      .where(and(eq(p.adjustsBillId, id), eq(p.workspaceId, scope.workspaceId), ne(p.status, "cancelled")))
      .limit(1);
    if (note) throw new PurchaseInputError("Cancel the credit or debit notes against this bill first.");
    await tx
      .update(p)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(p.id, id), eq(p.workspaceId, scope.workspaceId)));
    return "cancelled" as const;
  });
}

export async function addPurchasePayment(scope: PurchaseScope, billId: string, input: PurchasePaymentInput) {
  return db.transaction(async (tx) => {
    // Locked, so two payments at once cannot both fit the same balance.
    const [bill] = await tx
      .select({ status: p.status, kind: p.kind, total: p.total, amountPaid: p.amountPaid, billDate: p.billDate })
      .from(p)
      .where(and(eq(p.id, billId), eq(p.workspaceId, scope.workspaceId)))
      .for("update")
      .limit(1);
    if (!bill) throw new PurchaseInputError("That bill was not found.", 404);
    if (bill.status !== "active" || bill.kind !== "bill") {
      throw new PurchaseInputError("Payments are recorded on saved purchase bills only.");
    }
    const balance = toPaise(bill.total) - toPaise(bill.amountPaid);
    if (toPaise(input.amount) > balance) {
      throw new PurchaseInputError(`That is more than is left to pay (₹${formatPaise(Math.max(0, balance))}).`);
    }
    const [row] = await tx
      .insert(purchasePayments)
      .values({
        ...input,
        billId,
        orgId: scope.orgId,
        workspaceId: scope.workspaceId,
        createdByUserId: scope.userId,
      })
      .returning({ id: purchasePayments.id });
    await tx
      .update(p)
      .set({ amountPaid: sql`${p.amountPaid} + ${input.amount}`, updatedAt: new Date() })
      .where(eq(p.id, billId));
    return { id: row.id };
  });
}

export async function deletePurchasePayment(scope: PurchaseScope, billId: string, paymentId: string) {
  await db.transaction(async (tx) => {
    const [pay] = await tx
      .delete(purchasePayments)
      .where(
        and(
          eq(purchasePayments.id, paymentId),
          eq(purchasePayments.billId, billId),
          eq(purchasePayments.workspaceId, scope.workspaceId)
        )
      )
      .returning({ amount: purchasePayments.amount });
    if (!pay) throw new PurchaseInputError("That payment was not found.", 404);
    await tx
      .update(p)
      .set({ amountPaid: sql`greatest(${p.amountPaid} - ${pay.amount}, 0)`, updatedAt: new Date() })
      .where(and(eq(p.id, billId), eq(p.workspaceId, scope.workspaceId)));
  });
}

/**
 * The bills GSTR-3B needs for a period: dated in it (for reverse-charge tax in
 * 3.1(d)) or claimed in one of its months (for table 4).
 */
export async function loadPurchasesForReturn(
  workspaceId: string,
  range: { from: string; to: string },
  months: string[]
): Promise<PurchaseForReturn[]> {
  const rows = await db
    .select({
      kind: p.kind,
      status: p.status,
      gstin: p.gstin,
      billDate: p.billDate,
      itcPeriod: p.itcPeriod,
      reverseCharge: p.reverseCharge,
      supplyType: p.supplyType,
      itc: p.itc,
      taxableTotal: p.taxableTotal,
      igstTotal: p.igstTotal,
      cgstTotal: p.cgstTotal,
      sgstTotal: p.sgstTotal,
      cessTotal: p.cessTotal,
      isInterstate: p.isInterstate,
      // GSTR-3B table 5: the bill's nil-rated / exempt and non-GST lines. A 0%
      // line with no treatment chosen is nil-rated or exempt.
      nilExemptValue: sql<string>`coalesce((select sum(l.taxable_value) from ${purchaseBillLines} l
        where l.bill_id = ${p.id} and (l.gst_treatment in ('nil', 'exempt') or (l.gst_treatment is null and l.tax_rate = 0))), 0)::text`,
      nonGstValue: sql<string>`coalesce((select sum(l.taxable_value) from ${purchaseBillLines} l
        where l.bill_id = ${p.id} and l.gst_treatment = 'non_gst'), 0)::text`,
    })
    .from(p)
    .where(
      and(
        eq(p.workspaceId, workspaceId),
        eq(p.status, "active"),
        or(between(p.billDate, range.from, range.to), inArray(p.itcPeriod, months))
      )
    );
  return rows.map((r) => ({
    ...r,
    kind: r.kind as PurchaseKind,
    supplyType: r.supplyType as PurchaseSupplyType,
    itc: r.itc as ItcChoice,
  }));
}

/**
 * The bills GSTR-2B is matched against: issued to `gstin`, dated up to a year
 * before the period and to its end (a supplier may file an old bill late), or
 * claimed in one of its months. Saved bills only.
 */
export async function loadBooksForMatch(
  workspaceId: string,
  gstin: string,
  range: { from: string; to: string },
  months: string[]
): Promise<BookBill[]> {
  const from = `${Number(range.from.slice(0, 4)) - 1}${range.from.slice(4)}`;
  const rows = await db
    .select({
      id: p.id,
      kind: p.kind,
      billNumber: p.billNumber,
      billDate: p.billDate,
      vendor: p.vendor,
      itcPeriod: p.itcPeriod,
      taxableTotal: p.taxableTotal,
      igstTotal: p.igstTotal,
      cgstTotal: p.cgstTotal,
      sgstTotal: p.sgstTotal,
      cessTotal: p.cessTotal,
    })
    .from(p)
    .where(
      and(
        eq(p.workspaceId, workspaceId),
        eq(p.status, "active"),
        sql`upper(${p.gstin}) = ${gstin.toUpperCase()}`,
        or(between(p.billDate, from, range.to), inArray(p.itcPeriod, months))
      )
    )
    .orderBy(desc(p.billDate))
    .limit(50_000);
  return rows.map((r) => {
    const v = r.vendor as VendorSnapshot;
    return {
      id: r.id,
      kind: r.kind as PurchaseKind,
      billNumber: r.billNumber,
      billDate: r.billDate,
      vendorGstin: v?.gstin ?? null,
      vendorName: v?.name ?? "",
      itcPeriod: r.itcPeriod,
      taxable: toPaise(r.taxableTotal),
      igst: toPaise(r.igstTotal),
      cgst: toPaise(r.cgstTotal),
      sgst: toPaise(r.sgstTotal),
      cess: toPaise(r.cessTotal),
    };
  });
}

export interface ImportResult {
  key: string;
  number: string;
  ok: boolean;
  id?: string;
  error?: string;
}

/**
 * Saves 2B entries that are not in the books as purchase bills, linking each
 * to the saved supplier with the same GSTIN when there is one. Each is saved on
 * its own, so one bad entry does not stop the rest.
 */
export async function importGstr2Entries(
  scope: PurchaseScope,
  entries: Gstr2Entry[],
  options: { gstin: string; period: string }
): Promise<ImportResult[]> {
  const gstins = [...new Set(entries.map((e) => e.supplierGstin).filter((g): g is string => !!g))];
  const saved = gstins.length
    ? await db
        .select({ id: vendors.id, gstin: vendors.gstin })
        .from(vendors)
        .where(and(eq(vendors.orgId, scope.orgId), inArray(sql`upper(${vendors.gstin})`, gstins)))
    : [];
  const vendorOf = new Map(saved.map((v) => [(v.gstin ?? "").toUpperCase(), v.id]));

  const results: ImportResult[] = [];
  for (const e of entries) {
    const parsed = purchaseInputSchema.safeParse(
      entryToPurchase(e, { ourGstin: options.gstin, period: options.period, vendorId: vendorOf.get(e.supplierGstin ?? "") ?? null })
    );
    if (!parsed.success) {
      results.push({ key: e.key, number: e.number, ok: false, error: parsed.error.issues[0]?.message ?? "Could not read it." });
      continue;
    }
    try {
      const { id } = await createPurchase(scope, parsed.data);
      results.push({ key: e.key, number: e.number, ok: true, id });
    } catch (err) {
      const code = (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
      results.push({
        key: e.key,
        number: e.number,
        ok: false,
        error:
          code === "23505"
            ? "Already in your books."
            : err instanceof PurchaseInputError
              ? err.message
              : "Could not save it.",
      });
      if (code !== "23505" && !(err instanceof PurchaseInputError)) console.error("Purchases: 2B import failed:", err);
    }
  }
  return results;
}
