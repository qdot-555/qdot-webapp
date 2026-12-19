/**
 * GST TDS under section 51 of the CGST Act, for GSTR-7. Client-safe; amounts
 * in paise unless named otherwise.
 *
 *  - Who deducts: government departments, local authorities, government
 *    agencies and notified bodies, registered as TDS deductors.
 *  - When: on a payment to a supplier under a contract whose value, without
 *    GST, is more than ₹2,50,000.
 *  - How much: 2% of the payment without GST. 1% CGST + 1% SGST/UTGST when the
 *    supplier and the place of supply are in the deductor's State; 2% IGST
 *    when the supply is inter-State.
 *  - GSTR-7 is monthly, due by the 10th of the next month.
 */

import { z } from "zod";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOk } from "@/lib/gstin";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-06-01" → "1 Jun, 2026", as Swipe shows a period. */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}, ${y}`;
}

/** GSTR-7 for a month is due by the 10th of the next: "2026-10" → "10 Nov, 2026". */
export function gstr7DueDate(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return longDate(m === 12 ? `${y + 1}-01-10` : `${y}-${String(m + 1).padStart(2, "0")}-10`);
}

/** A contract worth this much or less, without GST, has no TDS. */
export const TDS_THRESHOLD_PAISE = 2_50_000_00;

export interface TdsTax {
  igst: number;
  cgst: number;
  sgst: number;
}

/** The TDS on a payment: 2% IGST across States, else 1% CGST + 1% SGST. */
export function tdsOn(amountPaise: number, interState: boolean): TdsTax {
  if (interState) return { igst: Math.round(amountPaise * 0.02), cgst: 0, sgst: 0 };
  const half = Math.round(amountPaise * 0.01);
  return { igst: 0, cgst: half, sgst: half };
}

/** Inter-State when the supplier's GSTIN is from another State than the deductor's. */
export function isInterState(deductorGstin: string, deducteeGstin: string): boolean {
  return deductorGstin.slice(0, 2) !== deducteeGstin.slice(0, 2);
}

/**
 * A supplier's GSTIN has "Z" as its 14th character. A TDS deductor's registration
 * (built on its TAN) has "D" there instead, so the deductor may have either.
 */
const GSTIN_RE = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]Z[0-9A-Z]$/;
const DEDUCTOR_GSTIN_RE = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z][ZD][0-9A-Z]$/;

const gstinOf = (pattern: RegExp) =>
  z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => pattern.test(v), "Enter a 15-character GSTIN, like 29AABCU9603R1ZJ.")
    .refine(gstinChecksumOk, GSTIN_CHECKSUM_MESSAGE);

const rupees = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === "number" ? v : Number(String(v).replace(/[,\s₹]/g, ""))))
  .refine((v) => Number.isFinite(v) && v > 0, "Enter the amount paid, more than zero.")
  .refine((v) => v < 1_00_00_00_00_000, "That amount is too large.")
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use at most two decimals.");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

export const tdsDeductionSchema = z
  .object({
    /** The deductor's GSTIN: one of the company's. */
    gstin: gstinOf(DEDUCTOR_GSTIN_RE),
    deducteeGstin: gstinOf(GSTIN_RE),
    deducteeName: z.string().trim().min(1, "Enter the supplier's name.").max(200),
    paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the date of payment."),
    amountPaid: rupees,
    /** Left out: worked out from the two GSTINs. */
    interState: z.boolean().optional(),
    reference: optionalText(100),
    notes: optionalText(500),
  })
  .refine((v) => v.gstin !== v.deducteeGstin, {
    message: "The supplier's GSTIN is your own. Enter the GSTIN of the supplier you paid.",
    path: ["deducteeGstin"],
  });

export type TdsDeductionInput = z.input<typeof tdsDeductionSchema>;

/** A deduction as the API returns it; amounts in paise. */
export interface TdsDeduction {
  id: string;
  gstin: string;
  deducteeGstin: string;
  deducteeName: string;
  paidOn: string;
  amountPaid: number;
  interState: boolean;
  igst: number;
  cgst: number;
  sgst: number;
  reference: string | null;
  notes: string | null;
}

export interface Gstr7Totals extends TdsTax {
  deductions: number;
  amountPaid: number;
  total: number;
}

/** GSTR-7 table 5: the tax deducted, to pay from the cash ledger. */
export function gstr7Totals(rows: TdsDeduction[]): Gstr7Totals {
  const t = { deductions: rows.length, amountPaid: 0, igst: 0, cgst: 0, sgst: 0, total: 0 };
  for (const r of rows) {
    t.amountPaid += r.amountPaid;
    t.igst += r.igst;
    t.cgst += r.cgst;
    t.sgst += r.sgst;
  }
  t.total = t.igst + t.cgst + t.sgst;
  return t;
}

/**
 * Table 3 of GSTR-7 has one row per deductee: several payments to the same
 * supplier in the month are added together, split by IGST or CGST + SGST.
 */
export function gstr7Table3(rows: TdsDeduction[]): Array<Omit<TdsDeduction, "id" | "paidOn" | "reference" | "notes" | "gstin">> {
  const by = new Map<string, Omit<TdsDeduction, "id" | "paidOn" | "reference" | "notes" | "gstin">>();
  for (const r of rows) {
    const key = `${r.deducteeGstin}|${r.interState ? "I" : "L"}`;
    const row = by.get(key) ?? {
      deducteeGstin: r.deducteeGstin,
      deducteeName: r.deducteeName,
      interState: r.interState,
      amountPaid: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
    };
    row.amountPaid += r.amountPaid;
    row.igst += r.igst;
    row.cgst += r.cgst;
    row.sgst += r.sgst;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => a.deducteeGstin.localeCompare(b.deducteeGstin));
}
