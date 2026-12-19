/**
 * GSTR-2B and GSTR-2A, as downloaded from the GST portal in JSON, read into one
 * shape and matched against the purchase bills in the books. Client-safe;
 * amounts are in paise.
 *
 * GSTR-2B (static, per month): `data.docdata.{b2b, b2ba, cdnr, cdnra, impg,
 * impgsez}`, each invoice with `inum`, `dt` (dd-mm-yyyy), `val`, `pos`, `rev`,
 * `itcavl`, and its tax in `items[]` (`rt`, `txval`, `igst`, `cgst`, `sgst`,
 * `cess`) or on the invoice itself.
 * GSTR-2A (dynamic): `b2b[].inv[]` with `idt`, `rchrg` and `itms[].itm_det`
 * (`iamt`, `camt`, `samt`, `csamt`); notes in `cdn[].nt[]`.
 */

import { toPaise } from "@/lib/billing/calc";
import type { PurchaseKind } from "./types";
import type { PurchaseInputRaw } from "./validation";

export class Gstr2ParseError extends Error {}

export type Gstr2Section = "b2b" | "b2ba" | "cdnr" | "cdnra" | "impg" | "impgsez";

export interface Gstr2RateRow {
  rate: number;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}

export interface Gstr2Entry {
  /** Stable within a file: section, supplier, number. */
  key: string;
  section: Gstr2Section;
  kind: PurchaseKind;
  supplierGstin: string | null;
  supplierName: string;
  number: string;
  /** ISO date. */
  date: string;
  pos: string | null;
  reverseCharge: boolean;
  /** GSTR-2B's "ITC availability"; GSTR-2A has none, so true. */
  itcAvailable: boolean;
  /** Why ITC is not available, as the portal says. */
  reason: string | null;
  /** When the supplier filed it, and for which period. */
  supplierFiledOn: string | null;
  value: number;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  rates: Gstr2RateRow[];
}

export interface ParsedGstr2 {
  kind: "2B" | "2A";
  gstin: string;
  /** MMYYYY */
  period: string;
  generatedOn: string | null;
  entries: Gstr2Entry[];
  /** Sections or rows that were not read, for the user to know. */
  notes: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
/** Rupees as the portal writes them (a number, sometimes a string) into paise. */
const paise = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(str(v).replace(/,/g, ""));
  return Number.isFinite(n) ? toPaise(n.toFixed(2)) : 0;
};

/** "05-10-2026" → "2026-10-05"; ISO dates pass through. */
export function portalDate(v: unknown): string {
  const s = str(v);
  const m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function rateRows(doc: Obj): Gstr2RateRow[] {
  // GSTR-2B: items[]; GSTR-2A: itms[].itm_det.
  const items = arr(doc.items).length ? arr(doc.items) : arr(doc.itms).map((i) => (isObj(i.itm_det) ? i.itm_det : i));
  const rows = items.map((i) => ({
    rate: Number(i.rt ?? 0) || 0,
    taxable: paise(i.txval),
    igst: paise(i.igst ?? i.iamt),
    cgst: paise(i.cgst ?? i.camt),
    sgst: paise(i.sgst ?? i.samt),
    cess: paise(i.cess ?? i.csamt),
  }));
  if (rows.length) return rows;
  // Only totals on the document: one row, its rate worked out.
  const taxable = paise(doc.txval);
  const igst = paise(doc.igst ?? doc.iamt);
  const cgst = paise(doc.cgst ?? doc.camt);
  const sgst = paise(doc.sgst ?? doc.samt);
  const tax = igst + cgst + sgst;
  return [{ rate: taxable ? Math.round((tax / taxable) * 1000) / 10 : 0, taxable, igst, cgst, sgst, cess: paise(doc.cess ?? doc.csamt) }];
}

function entryOf(
  section: Gstr2Section,
  kind: PurchaseKind,
  supplier: Obj | null,
  doc: Obj,
  fields: { number: unknown; date: unknown; rev: unknown }
): Gstr2Entry | null {
  const number = str(fields.number);
  const date = portalDate(fields.date);
  if (!number || !date) return null;
  const rates = rateRows(doc);
  const sum = (k: keyof Omit<Gstr2RateRow, "rate">) => rates.reduce((s, r) => s + r[k], 0);
  const gstin = supplier ? str(supplier.ctin).toUpperCase() || null : null;
  return {
    key: `${section}|${gstin ?? ""}|${number}`,
    section,
    kind,
    supplierGstin: gstin,
    supplierName: (supplier && str(supplier.trdnm)) || gstin || "Customs (bill of entry)",
    number,
    date,
    pos: str(doc.pos) || null,
    reverseCharge: str(fields.rev).toUpperCase() === "Y",
    itcAvailable: str(doc.itcavl).toUpperCase() !== "N",
    reason: str(doc.rsn) || null,
    supplierFiledOn: supplier ? portalDate(supplier.supfildt ?? supplier.fldtr1) || null : null,
    value: paise(doc.val) || sum("taxable") + sum("igst") + sum("cgst") + sum("sgst") + sum("cess"),
    taxable: sum("taxable"),
    igst: sum("igst"),
    cgst: sum("cgst"),
    sgst: sum("sgst"),
    cess: sum("cess"),
    rates,
  };
}

const noteKind = (t: unknown): PurchaseKind => (str(t).toUpperCase() === "D" ? "debit_note" : "credit_note");

/** Reads a GSTR-2B or GSTR-2A JSON file from the portal. */
export function parseGstr2(raw: unknown): ParsedGstr2 {
  if (!isObj(raw)) throw new Gstr2ParseError("This is not a GSTR-2B or GSTR-2A file from the GST portal.");
  const notes: string[] = [];
  const entries: Gstr2Entry[] = [];
  const push = (e: Gstr2Entry | null) => {
    if (e) entries.push(e);
  };

  const data = isObj(raw.data) ? raw.data : raw;
  // GSTR-2B
  if (isObj(data.docdata) || str(data.rtnprd)) {
    const d = isObj(data.docdata) ? data.docdata : {};
    for (const section of ["b2b", "b2ba"] as const) {
      for (const s of arr(d[section])) {
        for (const inv of arr(s.inv)) push(entryOf(section, "bill", s, inv, { number: inv.inum, date: inv.dt, rev: inv.rev }));
      }
    }
    for (const section of ["cdnr", "cdnra"] as const) {
      for (const s of arr(d[section])) {
        for (const nt of arr(s.nt)) push(entryOf(section, noteKind(nt.typ), s, nt, { number: nt.ntnum, date: nt.dt, rev: nt.rev }));
      }
    }
    for (const section of ["impg", "impgsez"] as const) {
      for (const b of arr(d[section])) {
        const supplier = section === "impgsez" && str(b.ctin) ? b : null;
        push(entryOf(section, "bill", supplier, b, { number: b.boenum, date: b.boedt, rev: "N" }));
      }
    }
    for (const other of ["isd", "isda", "ecom", "ecoma"]) {
      if (arr(d[other]).length) notes.push(`${other.toUpperCase()} entries are not matched here; check them on the portal.`);
    }
    const gstin = str(data.gstin).toUpperCase();
    const period = str(data.rtnprd);
    if (!/^\d{6}$/.test(period)) throw new Gstr2ParseError("The file has no return period (rtnprd). Download GSTR-2B again from the portal.");
    return { kind: "2B", gstin, period, generatedOn: portalDate(data.gendt) || null, entries, notes };
  }

  // GSTR-2A
  if (Array.isArray(data.b2b) || Array.isArray(data.cdn) || str(data.fp)) {
    for (const s of arr(data.b2b)) {
      for (const inv of arr(s.inv)) push(entryOf("b2b", "bill", s, inv, { number: inv.inum, date: inv.idt, rev: inv.rchrg }));
    }
    for (const s of arr(data.cdn)) {
      for (const nt of arr(s.nt)) push(entryOf("cdnr", noteKind(nt.ntty), s, nt, { number: nt.nt_num, date: nt.nt_dt, rev: nt.rchrg }));
    }
    for (const other of ["b2ba", "cdna", "isd", "tds", "tcs", "impg"]) {
      if (arr(data[other]).length) notes.push(`${other.toUpperCase()} entries are not matched here; check them on the portal.`);
    }
    const period = str(data.fp);
    if (!/^\d{6}$/.test(period)) throw new Gstr2ParseError("The file has no return period (fp). Download GSTR-2A again from the portal.");
    return { kind: "2A", gstin: str(data.gstin).toUpperCase(), period, generatedOn: null, entries, notes };
  }

  throw new Gstr2ParseError("This is not a GSTR-2B or GSTR-2A file from the GST portal. Download the JSON from Returns → GSTR-2B.");
}

/** A purchase bill from the books, as matching needs it. */
export interface BookBill {
  id: string;
  kind: PurchaseKind;
  billNumber: string;
  billDate: string;
  vendorGstin: string | null;
  vendorName: string;
  itcPeriod: string;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}

export type MatchStatus = "matched" | "mismatch" | "only_2b" | "only_books";

export interface MatchRow {
  status: MatchStatus;
  entry: Gstr2Entry | null;
  bill: BookBill | null;
  differences: string[];
}

export interface Reconciliation {
  rows: MatchRow[];
  summary: Record<MatchStatus, { count: number; tax: number }>;
}

/** "INV/0012-26" → "INV001226"; loosely, also without leading zeros: "INV1226". */
export const strictNumber = (n: string) => n.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const looseNumber = (n: string) => strictNumber(n).replace(/(^|[A-Z])0+(?=\d)/g, "$1");

/** Within a rupee: rounding on either side is not a difference. */
const TOLERANCE = 100;

const rupees = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function differencesOf(e: Gstr2Entry, b: BookBill): string[] {
  const out: string[] = [];
  if (e.date !== b.billDate) out.push(`Date: ${e.date.split("-").reverse().join("-")} in 2B, ${b.billDate.split("-").reverse().join("-")} in books`);
  for (const [k, label] of [
    ["taxable", "Taxable value"],
    ["igst", "IGST"],
    ["cgst", "CGST"],
    ["sgst", "SGST"],
    ["cess", "Cess"],
  ] as const) {
    if (Math.abs(e[k] - b[k]) > TOLERANCE) out.push(`${label}: ${rupees(e[k])} in 2B, ${rupees(b[k])} in books`);
  }
  if (e.kind !== b.kind) out.push(`Type: ${e.kind.replace("_", " ")} in 2B, ${b.kind.replace("_", " ")} in books`);
  return out;
}

const taxOf = (t: { igst: number; cgst: number; sgst: number; cess: number }) => t.igst + t.cgst + t.sgst + t.cess;

/**
 * Matches each 2B entry to a bill by supplier GSTIN and bill number (exactly,
 * then ignoring punctuation and leading zeros). Bills left over count as "only
 * in books" when their credit is claimed in one of `months`: claimed, but not
 * (yet) in the supplier's return.
 */
export function reconcile(parsed: ParsedGstr2, books: BookBill[], months: string[]): Reconciliation {
  const used = new Set<string>();
  const byStrict = new Map<string, BookBill[]>();
  const byLoose = new Map<string, BookBill[]>();
  for (const b of books) {
    const g = (b.vendorGstin ?? "").toUpperCase();
    const ks = `${g}|${strictNumber(b.billNumber)}`;
    const kl = `${g}|${looseNumber(b.billNumber)}`;
    byStrict.set(ks, [...(byStrict.get(ks) ?? []), b]);
    byLoose.set(kl, [...(byLoose.get(kl) ?? []), b]);
  }
  const take = (list: BookBill[] | undefined, kind: PurchaseKind) => {
    const free = (list ?? []).filter((b) => !used.has(b.id));
    return free.find((b) => b.kind === kind) ?? free[0] ?? null;
  };

  const rows: MatchRow[] = [];
  for (const e of parsed.entries) {
    const g = (e.supplierGstin ?? "").toUpperCase();
    const bill =
      take(byStrict.get(`${g}|${strictNumber(e.number)}`), e.kind) ?? take(byLoose.get(`${g}|${looseNumber(e.number)}`), e.kind);
    if (!bill) {
      rows.push({ status: "only_2b", entry: e, bill: null, differences: [] });
      continue;
    }
    used.add(bill.id);
    const differences = differencesOf(e, bill);
    rows.push({ status: differences.length ? "mismatch" : "matched", entry: e, bill, differences });
  }
  const inPeriod = new Set(months);
  for (const b of books) {
    if (!used.has(b.id) && inPeriod.has(b.itcPeriod)) rows.push({ status: "only_books", entry: null, bill: b, differences: [] });
  }

  const summary = {
    matched: { count: 0, tax: 0 },
    mismatch: { count: 0, tax: 0 },
    only_2b: { count: 0, tax: 0 },
    only_books: { count: 0, tax: 0 },
  } satisfies Reconciliation["summary"];
  for (const r of rows) {
    const sign = (r.entry?.kind ?? r.bill?.kind) === "credit_note" ? -1 : 1;
    summary[r.status].count += 1;
    summary[r.status].tax += taxOf(r.entry ?? r.bill!) * sign;
  }
  return { rows, summary };
}

/**
 * A purchase bill to save from a 2B entry: one line per tax rate, priced at
 * the taxable value, so the tax works out as the supplier filed it.
 */
export function entryToPurchase(
  e: Gstr2Entry,
  options: { ourGstin: string; period: string; vendorId: string | null }
): PurchaseInputRaw {
  const imported = e.section === "impg" || e.section === "impgsez";
  const ourState = options.ourGstin.slice(0, 2);
  const rows = e.rates.filter((r) => r.taxable !== 0 || r.igst + r.cgst + r.sgst !== 0);
  return {
    kind: e.kind,
    status: "active",
    vendorId: options.vendorId,
    vendor: {
      name: e.supplierName.slice(0, 200),
      gstin: e.supplierGstin,
      stateCode: e.supplierGstin?.slice(0, 2) ?? null,
      address: null,
      phone: null,
    },
    billNumber: e.number.slice(0, 40),
    billDate: e.date,
    dueDate: null,
    gstin: options.ourGstin,
    placeOfSupply: e.pos && /^\d{2}$/.test(e.pos) ? e.pos : ourState,
    reverseCharge: !imported && e.reverseCharge,
    supplyType: e.section === "impg" ? "import_goods" : e.section === "impgsez" ? "sez" : "regular",
    itc: e.itcAvailable ? "eligible" : "not_claimed",
    itcPeriod: options.period,
    adjustsBillId: null,
    roundOff: false,
    notes: `Imported from GSTR-2B ${options.period.slice(0, 2)}/${options.period.slice(2)}.`,
    lines: (rows.length ? rows : e.rates.slice(0, 1)).map((r) => ({
      name: `As filed by the supplier (${r.rate}% GST)`,
      hsn: null,
      unit: null,
      quantity: "1",
      unitPrice: (r.taxable / 100).toFixed(2),
      priceIncludesTax: false,
      discountPercent: "0",
      taxRate: String(r.rate),
      cessRate: r.taxable ? String(Math.round((r.cess / r.taxable) * 10000) / 100) : "0",
    })),
  };
}
