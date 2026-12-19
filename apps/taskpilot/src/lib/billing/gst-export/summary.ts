/**
 * What a GSTR-1 register comes to, table by table, as the GST portal's summary
 * shows it: for the GST returns screen, before the file is downloaded.
 * Client-safe; every amount is in paise.
 */

import type { RateBucket } from "./common";
import type { Gstr1Register } from "./gstr1";

export type Gstr1SummaryKey = "b2b" | "b2cl" | "exp" | "b2cs" | "cdnr" | "cdnur" | "nil" | "hsn" | "docs";

export interface Gstr1SummaryRow {
  key: Gstr1SummaryKey;
  /** The table number on the return. */
  table: string;
  label: string;
  /** Documents, or rows for the tables that add up (B2CS, HSN). */
  count: number;
  /** What the count counts, for the screen. */
  unit: "documents" | "rows";
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  /** Invoice values for the tables that list documents; taxable value plus tax otherwise. */
  value: number;
}

export interface Gstr1Summary {
  rows: Gstr1SummaryRow[];
  /** The tax on outward supplies the period comes to, credit notes taken off. */
  liability: { taxable: number; igst: number; cgst: number; sgst: number; cess: number; total: number };
  documents: { issued: number; cancelled: number };
}

const zero = () => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 });

function addBuckets(into: ReturnType<typeof zero>, buckets: RateBucket[], sign: number) {
  for (const b of buckets) {
    into.taxable += b.taxable * sign;
    into.igst += b.igst * sign;
    into.cgst += b.cgst * sign;
    into.sgst += b.sgst * sign;
    into.cess += b.cess * sign;
  }
}

export function gstr1Summary(register: Gstr1Register): Gstr1Summary {
  const rows: Gstr1SummaryRow[] = [];

  // On a reverse-charge supply the buyer pays the tax, so it is not the seller's
  // liability (GSTR-3B 6.1 leaves it out the same way).
  const reverseChargeTax = zero();
  const entryRow = (key: "b2b" | "b2cl" | "exp" | "cdnr" | "cdnur", table: string, label: string) => {
    const of = register.entries.filter((e) => e.section === key);
    const t = zero();
    let value = 0;
    for (const e of of) {
      // A credit note takes value and tax off; a debit note adds them.
      const sign = e.noteType === "C" ? -1 : 1;
      addBuckets(t, e.buckets, sign);
      if (e.reverseCharge) addBuckets(reverseChargeTax, e.buckets, sign);
      value += e.value * sign;
    }
    rows.push({ key, table, label, count: of.length, unit: "documents", ...t, value });
  };

  entryRow("b2b", "4A, 4B, 6B, 6C", "B2B invoices");
  entryRow("b2cl", "5", "B2C (large) invoices");
  entryRow("exp", "6A", "Exports");

  const b2cs = zero();
  for (const r of register.b2cs) addBuckets(b2cs, [r], 1);
  rows.push({
    key: "b2cs",
    table: "7",
    label: "B2C (small)",
    count: register.b2cs.length,
    unit: "rows",
    ...b2cs,
    value: b2cs.taxable + b2cs.igst + b2cs.cgst + b2cs.sgst + b2cs.cess,
  });

  entryRow("cdnr", "9B", "Credit / debit notes (registered)");
  entryRow("cdnur", "9B", "Credit / debit notes (unregistered)");

  const nil = register.nil.reduce((s, n) => s + n.nil + n.exempt + n.nonGst, 0);
  rows.push({ key: "nil", table: "8", label: "Nil rated, exempted and non-GST", count: register.nil.length, unit: "rows", ...zero(), taxable: nil, value: nil });

  const hsnRows = [...register.hsnB2b, ...register.hsnB2c];
  const hsn = zero();
  for (const r of hsnRows) addBuckets(hsn, [r], 1);
  rows.push({
    key: "hsn",
    table: "12",
    label: "HSN-wise summary",
    count: hsnRows.length,
    unit: "rows",
    ...hsn,
    value: hsnRows.reduce((s, r) => s + r.value, 0),
  });

  const issued = register.docIssue.reduce((s, d) => s + d.total, 0);
  const cancelled = register.docIssue.reduce((s, d) => s + d.cancelled, 0);
  rows.push({ key: "docs", table: "13", label: "Documents issued", count: issued, unit: "documents", ...zero(), value: 0 });

  const liability = zero();
  for (const r of rows) {
    if (r.key === "nil" || r.key === "hsn" || r.key === "docs") continue;
    liability.taxable += r.taxable;
    liability.igst += r.igst;
    liability.cgst += r.cgst;
    liability.sgst += r.sgst;
    liability.cess += r.cess;
  }
  liability.igst -= reverseChargeTax.igst;
  liability.cgst -= reverseChargeTax.cgst;
  liability.sgst -= reverseChargeTax.sgst;
  liability.cess -= reverseChargeTax.cess;

  return {
    rows,
    liability: { ...liability, total: liability.igst + liability.cgst + liability.sgst + liability.cess },
    documents: { issued, cancelled },
  };
}

/** "2026-11" → "Nov 2026"; with `months` 3, the quarter it starts: "Oct–Dec 2026". */
export function periodLabel(period: string, months: 1 | 3): string {
  const [y, m] = period.split("-").map(Number);
  const name = (i: number) => new Date(Date.UTC(2000, i, 1)).toLocaleString("en-IN", { month: "short", timeZone: "UTC" });
  if (months === 1) return `${name(m - 1)} ${y}`;
  const endIdx = y * 12 + (m - 1) + 2;
  const ey = Math.floor(endIdx / 12);
  return `${name(m - 1)}–${name(endIdx % 12)} ${ey}`;
}

/** The months and quarters of an Indian financial year starting April `fyStart`, newest first, up to `today`. */
export function periodChoices(fyStart: number, today: string, months: 1 | 3): string[] {
  const out: string[] = [];
  for (let i = 0; i < 12; i += months) {
    const idx = fyStart * 12 + 3 + i;
    const p = `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
    if (`${p}-01` <= today) out.push(p);
  }
  return out.reverse();
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "102026" → "OCT-2026"; a quarter ending there → "OCT-DEC-2026". */
export function periodTag(fp: string, months: 1 | 3): string {
  const m = Number(fp.slice(0, 2));
  const y = fp.slice(2);
  const last = MONTHS[m - 1];
  return months === 1 ? `${last}-${y}` : `${MONTHS[(m + 9) % 12]}-${last}-${y}`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * The month's folder as an accountant names it: the month's place in the
 * financial year, then the month: "2026-10" → "7.October-26". A quarter:
 * "2026-10" with `months` 3 → "Q3.October-December-26".
 */
export function periodFolderName(period: string, months: 1 | 3): string {
  const [y, m] = period.split("-").map(Number);
  const nth = ((m + 8) % 12) + 1; // April is 1, March is 12
  if (months === 1) return `${nth}.${MONTH_NAMES[m - 1]}-${String(y % 100).padStart(2, "0")}`;
  const endIdx = y * 12 + (m - 1) + 2;
  const ey = Math.floor(endIdx / 12);
  return `Q${Math.ceil(nth / 3)}.${MONTH_NAMES[m - 1]}-${MONTH_NAMES[endIdx % 12]}-${String(ey % 100).padStart(2, "0")}`;
}

/** The ZIP's name: the period folder, and the GSTIN when the company files under more than one. */
export function periodZipName(period: string, months: 1 | 3, gstin: string, severalGstins: boolean): string {
  return `${periodFolderName(period, months)}${severalGstins ? ` (${gstin})` : ""}.zip`;
}

/** What a period's downloads are called, as the GST offline tool names its file: "29ABC…_GSTR1_OCT-2026". */
export function gstr1FileBase(gstin: string, fp: string, months: 1 | 3): string {
  return `${gstin}_GSTR1_${periodTag(fp, months)}`;
}
