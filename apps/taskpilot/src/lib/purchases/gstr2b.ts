/**
 * GSTR-2B and GSTR-2A, as downloaded from the GST portal in JSON, read into one
 * shape and matched against the purchase bills in the books. Client-safe;
 * amounts are in paise.
 *
 * GSTR-2B (static, per month): `data.docdata.{b2b, b2ba, cdnr, cdnra, impg,
 * impgsez, isd, isda}`, each invoice with `inum`, `dt` (dd-mm-yyyy), `val`, `pos`, `rev`,
 * `itcavl`, and its tax in `items[]` (`rt`, `txval`, `igst`, `cgst`, `sgst`,
 * `cess`) or on the invoice itself. ISD credit: `isd[]` per distributor
 * (`ctin`, `trdnm`), its documents in `doclist[]` (`doctyp` I or C, `docnum`,
 * `docdt`, `itcelg`, and the tax distributed: `igst`, `cgst`, `sgst`, `cess`).
 * GSTR-2A (dynamic): `b2b[].inv[]` with `idt`, `rchrg` and `itms[].itm_det`
 * (`iamt`, `camt`, `samt`, `csamt`); notes in `cdn[].nt[]`.
 */

import { toPaise } from "@/lib/billing/calc";
import type { PurchaseKind } from "./types";
import type { PurchaseInputRaw } from "./validation";

export class Gstr2ParseError extends Error {}

export const GSTR2_SECTIONS = ["b2b", "b2ba", "cdnr", "cdnra", "impg", "impgsez", "isd", "isda"] as const;
export type Gstr2Section = (typeof GSTR2_SECTIONS)[number];
/** Credit distributed by our Input Service Distributor: GSTR-3B 4(A)(4). */
export const isIsdSection = (s: Gstr2Section) => s === "isd" || s === "isda";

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
  /** For an amendment (B2BA, CDNRA): the number it was first filed under. */
  originalNumber: string | null;
  /** An SEZ unit's invoice (SEZWP, SEZWOP): integrated tax, whatever the States. */
  sez: boolean;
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
  fields: { number: unknown; date: unknown; rev: unknown; original?: unknown }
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
    originalNumber: str(fields.original) || null,
    sez: /^SEZ/i.test(str(doc.typ ?? doc.inv_typ)),
    date,
    pos: str(doc.pos) || null,
    reverseCharge: str(fields.rev).toUpperCase() === "Y",
    itcAvailable: str(doc.itcavl ?? doc.itcelg).toUpperCase() !== "N",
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
        for (const inv of arr(s.inv)) {
          push(entryOf(section, "bill", s, inv, { number: inv.inum, date: inv.dt, rev: inv.rev, original: inv.oinum }));
        }
      }
    }
    for (const section of ["cdnr", "cdnra"] as const) {
      for (const s of arr(d[section])) {
        for (const nt of arr(s.nt)) {
          // A note's "typ" is C or D; its supply type is in "suptyp".
          push(
            entryOf(section, noteKind(nt.typ), s, { ...nt, typ: nt.suptyp }, {
              number: nt.ntnum,
              date: nt.dt,
              rev: nt.rev,
              original: nt.ontnum,
            })
          );
        }
      }
    }
    for (const b of arr(d.impg)) push(entryOf("impg", "bill", null, b, { number: b.boenum, date: b.boedt, rev: "N" }));
    // From an SEZ unit: grouped under the unit, its bills of entry in "boe".
    for (const s of arr(d.impgsez)) {
      const boes = arr(s.boe).length ? arr(s.boe) : [s];
      for (const b of boes) push(entryOf("impgsez", "bill", str(s.ctin) ? s : null, b, { number: b.boenum, date: b.boedt, rev: "N" }));
    }
    // ISD credit: tax amounts only, no taxable value. A credit note (C) takes credit back.
    for (const section of ["isd", "isda"] as const) {
      for (const s of arr(d[section])) {
        for (const doc of arr(s.doclist)) {
          push(
            entryOf(section, str(doc.doctyp).toUpperCase() === "C" ? "credit_note" : "bill", s, { ...doc, txval: 0 }, {
              number: doc.docnum,
              date: doc.docdt,
              rev: "N",
              original: doc.odocnum ?? doc.oinvnum,
            })
          );
        }
      }
    }
    for (const other of ["ecom", "ecoma"]) {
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
      for (const inv of arr(s.inv)) {
        push(entryOf("b2b", "bill", s, { ...inv, typ: inv.inv_typ }, { number: inv.inum, date: inv.idt, rev: inv.rchrg }));
      }
    }
    for (const s of arr(data.cdn)) {
      for (const nt of arr(s.nt)) {
        push(entryOf("cdnr", noteKind(nt.ntty), s, { ...nt, typ: nt.inv_typ }, { number: nt.nt_num, date: nt.nt_dt, rev: nt.rchrg }));
      }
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
    const find = (n: string) =>
      take(byStrict.get(`${g}|${strictNumber(n)}`), e.kind) ?? take(byLoose.get(`${g}|${looseNumber(n)}`), e.kind);
    let bill = find(e.number);
    // An amendment is the same bill under its new number: in the books it may
    // still have the old one. It is never a second bill to add.
    const viaOriginal = !bill && !!e.originalNumber;
    if (viaOriginal) bill = find(e.originalNumber!);
    if (!bill) {
      rows.push({ status: "only_2b", entry: e, bill: null, differences: [] });
      continue;
    }
    used.add(bill.id);
    const differences = differencesOf(e, bill);
    if (viaOriginal) differences.unshift(`Amended by the supplier: number ${e.originalNumber} is now ${e.number}`);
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

/** GST rates a bill can carry; a blended rate is split between two of them. */
const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];

interface Piece {
  taxable: number;
  rate: number;
  cessRate: number;
}

/**
 * Splits `taxable` paise between rates `lo` and `hi` (percent) so the tax on
 * the two parts adds up to `amount` paise: a = (T·hi − 100·X) / (hi − lo).
 */
function splitBetween(taxable: number, amount: number, lo: number, hi: number): Array<{ taxable: number; rate: number }> {
  if (hi === lo || taxable <= 0) return [{ taxable, rate: lo }];
  const a = Math.min(taxable, Math.max(0, Math.round((taxable * hi - 100 * amount) / (hi - lo))));
  return [
    { taxable: a, rate: lo },
    { taxable: taxable - a, rate: hi },
  ].filter((x) => x.taxable > 0);
}

const near = (taxable: number, rate: number, amount: number) => Math.abs(Math.round((taxable * rate) / 100) - amount) <= 1;

/** The rate pieces of one filed row, so both GST and cess come out as filed. */
function piecesOf(r: Gstr2RateRow): Piece[] {
  const tax = r.igst + r.cgst + r.sgst;
  let gst: Array<{ taxable: number; rate: number }>;
  if (r.taxable <= 0) gst = [{ taxable: r.taxable, rate: r.rate }];
  else if (near(r.taxable, r.rate, tax)) gst = [{ taxable: r.taxable, rate: r.rate }];
  else {
    // No rate on the row (a bill of entry), or a blended one: two standard rates.
    const blended = (tax * 100) / r.taxable;
    const lo = [...GST_RATES].reverse().find((x) => x <= blended) ?? 0;
    const hi = GST_RATES.find((x) => x >= blended) ?? GST_RATES[GST_RATES.length - 1];
    gst = splitBetween(r.taxable, tax, lo, hi);
  }
  // Cess goes to each piece in proportion; a rate per piece is in 0.01%
  // steps, so a piece whose cess falls between two steps is split again.
  const out: Piece[] = [];
  let cessLeft = r.cess;
  gst.forEach((g, i) => {
    const cess = i === gst.length - 1 ? cessLeft : Math.round((r.cess * g.taxable) / (r.taxable || 1));
    cessLeft -= cess;
    if (cess === 0 || g.taxable <= 0) {
      out.push({ ...g, cessRate: 0 });
      return;
    }
    const c = (cess * 100) / g.taxable;
    const lo = Math.floor(c * 100) / 100;
    if (near(g.taxable, lo, cess)) {
      out.push({ ...g, cessRate: lo });
      return;
    }
    for (const part of splitBetween(g.taxable, cess, lo, Math.round((lo + 0.01) * 100) / 100)) {
      out.push({ taxable: part.taxable, rate: g.rate, cessRate: part.rate });
    }
  });
  return out;
}

/**
 * A purchase bill to save from a 2B entry: lines priced at the taxable value
 * at the filed rates, so its tax adds up to what the supplier filed (to the
 * paisa per line).
 */
export function entryToPurchase(
  e: Gstr2Entry,
  options: { ourGstin: string; period: string; vendorId: string | null }
): PurchaseInputRaw {
  if (isIsdSection(e.section)) return isdToPurchase(e, options);
  const imported = e.section === "impg" || e.section === "impgsez";
  const ourState = options.ourGstin.slice(0, 2);
  const rows = e.rates.filter((r) => r.taxable !== 0 || r.igst + r.cgst + r.sgst !== 0);
  const pieces = (rows.length ? rows : e.rates.slice(0, 1)).flatMap(piecesOf);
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
    // A bill of entry, from abroad or from an SEZ unit, is an import of goods
    // (4(A)(1)); an SEZ unit's invoice is an inter-State supply (4(A)(5)).
    supplyType: imported ? "import_goods" : e.sez ? "sez" : "regular",
    itc: e.itcAvailable ? "eligible" : "not_claimed",
    itcPeriod: options.period,
    adjustsBillId: null,
    roundOff: false,
    notes: `Imported from GSTR-2B ${options.period.slice(0, 2)}/${options.period.slice(2)}.`,
    lines: pieces.map((r) => ({
      name: `As filed by the supplier (${r.rate}% GST${r.cessRate ? `, ${r.cessRate}% cess` : ""})`,
      hsn: null,
      unit: null,
      quantity: "1",
      unitPrice: (r.taxable / 100).toFixed(2),
      priceIncludesTax: false,
      discountPercent: "0",
      taxRate: String(r.rate),
      cessRate: String(r.cessRate),
    })),
  };
}

/** An ISD document as a purchase: the tax distributed, nothing payable. */
function isdToPurchase(
  e: Gstr2Entry,
  options: { ourGstin: string; period: string; vendorId: string | null }
): PurchaseInputRaw {
  const r = (p: number) => (Math.abs(p) / 100).toFixed(2);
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
    placeOfSupply: options.ourGstin.slice(0, 2),
    reverseCharge: false,
    supplyType: "isd",
    itc: e.itcAvailable ? "eligible" : "not_claimed",
    itcPeriod: options.period,
    adjustsBillId: null,
    roundOff: false,
    notes: `ISD credit imported from GSTR-2B ${options.period.slice(0, 2)}/${options.period.slice(2)}.`,
    lines: isdLines(e, r),
  };
}

/**
 * One line per kind of tax: a line is either IGST, or CGST and SGST, so an ISD
 * document distributing both comes in as two lines. Cess goes with the first.
 */
function isdLines(e: Gstr2Entry, r: (p: number) => string): PurchaseInputRaw["lines"] {
  const base = {
    hsn: null,
    unit: null,
    quantity: "1",
    unitPrice: "0",
    priceIncludesTax: false,
    discountPercent: "0",
    taxRate: "0",
    cessRate: "0",
  };
  const name = "Input tax credit distributed by the ISD";
  const local = e.cgst !== 0 || e.sgst !== 0;
  const inter = e.igst !== 0 || !local;
  const lines: PurchaseInputRaw["lines"] = [];
  if (inter) {
    lines.push({ ...base, name: local ? `${name} (IGST)` : name, igst: r(e.igst), cgst: "0", sgst: "0", cess: r(e.cess) });
  }
  if (local) {
    const cess = inter ? "0" : r(e.cess);
    lines.push({ ...base, name: inter ? `${name} (CGST and SGST)` : name, igst: "0", cgst: r(e.cgst), sgst: r(e.sgst), cess });
  }
  return lines;
}
