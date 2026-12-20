/**
 * What every GST export shares: the document shape the builders read, the
 * issues they report, and the small conversions the GST formats insist on
 * (dates, unit codes, state names, HSN checks, addresses).
 *
 * Client-safe and pure: no database, no Node. The builders take documents in
 * and hand files out, so they can be tested without a server.
 */

import { formatPaise, scaleToInrPaise, toPaise } from "../calc";
import { isForeignCurrency, normalizeCurrencyCode } from "../currencies";
import { FOREIGN_COUNTRY, GSTIN_PATTERN, gstStateName, stateCodeFromGstin } from "../gst-states";
import type { SupplyType } from "../supply";
import type {
  BillingCharge,
  BillingDocType,
  BillingExpense,
  BillingLine,
  GstTreatment,
  PartySnapshot,
  SellerSnapshot,
  ShipToDetails,
  TransportDetails,
} from "../types";
import { UNITS } from "@/lib/units";

// --- The document the exports read -------------------------------------------

export type ExportLine = Pick<
  BillingLine,
  | "name"
  | "description"
  | "hsn"
  | "unit"
  | "quantity"
  | "unitPrice"
  | "priceIncludesTax"
  | "discountAmount"
  | "taxRate"
  | "cessRate"
  | "gstTreatment"
  | "taxableValue"
  | "cgst"
  | "sgst"
  | "igst"
  | "cess"
  | "total"
>;

/** On a credit or debit note: the invoice it adjusts, as far as GST reporting needs it. */
export interface AdjustedInvoice {
  number: string;
  issueDate: string;
  total: string;
  supplyType: SupplyType;
  isInterstate: boolean;
  currency?: string;
  exchangeRate?: string;
}

/** An issued invoice or note, as the GST exports need it. */
export interface ExportDocument {
  id: string;
  docType: BillingDocType;
  status: string;
  number: string;
  fy: string;
  sequence: number;
  prefixId: string | null;
  suffixId: string | null;
  issueDate: string;
  customer: PartySnapshot;
  seller: SellerSnapshot;
  placeOfSupply: string | null;
  isInterstate: boolean;
  supplyType: SupplyType;
  currency?: string;
  exchangeRate?: string;
  total: string;
  roundOff: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  amountPaid: string;
  notes: string | null;
  shipTo: ShipToDetails | null;
  transport: TransportDetails | null;
  charges: BillingCharge[];
  expenses?: BillingExpense[];
  lines: ExportLine[];
  adjusts: AdjustedInvoice | null;
  /** On a delivery challan: why the goods moved, which decides its Table 13 row. */
  challanType?: string | null;
}

// --- Issues --------------------------------------------------------------------

/**
 * "error": no file can be made (a draft, a quotation, no GSTIN to file under).
 * "warning": the file is made, but the portal will reject or question it until fixed.
 * "info": worth knowing; nothing to fix.
 */
export type ExportIssueLevel = "error" | "warning" | "info";

export interface ExportIssue {
  level: ExportIssueLevel;
  message: string;
  /** The document it is about, when the export covers several. */
  document?: string;
}

export class ExportIssues {
  readonly list: ExportIssue[] = [];
  private readonly seen = new Set<string>();

  add(level: ExportIssueLevel, message: string, document?: string) {
    const key = `${level}|${document ?? ""}|${message}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.list.push(document ? { level, message, document } : { level, message });
  }
  error(message: string, document?: string) {
    this.add("error", message, document);
  }
  warn(message: string, document?: string) {
    this.add("warning", message, document);
  }
  info(message: string, document?: string) {
    this.add("info", message, document);
  }
  get hasErrors() {
    return this.list.some((i) => i.level === "error");
  }
  errors() {
    return this.list.filter((i) => i.level === "error");
  }
  /** Everything but errors, for a file that was made. */
  notes() {
    return this.list.filter((i) => i.level !== "error");
  }
}

/** Thrown when an export cannot be made at all; carries every reason. */
export class GstExportError extends Error {
  constructor(readonly issues: ExportIssue[]) {
    super(issues.find((i) => i.level === "error")?.message ?? "This document cannot be exported.");
    this.name = "GstExportError";
  }
}

// --- Money -------------------------------------------------------------------------

/** The exchange rate to INR for a document: "1" for INR, or the stored rate for foreign currencies. */
export function docInrRate(doc: { currency?: string; exchangeRate?: string }): string {
  return isForeignCurrency(doc.currency) ? doc.exchangeRate || "1" : "1";
}

/** Convert a stored decimal amount on a document into INR paise for GST reporting. */
export function toInrPaise(
  doc: { currency?: string; exchangeRate?: string },
  value: string | null | undefined
): number {
  return scaleToInrPaise(toPaise(value), docInrRate(doc));
}

/** Add an informational note when a foreign-currency document is converted to INR for GST. */
export function noteForeignConversion(
  doc: Pick<ExportDocument, "number" | "currency" | "exchangeRate">,
  issues: ExportIssues
) {
  if (!isForeignCurrency(doc.currency)) return;
  const code = normalizeCurrencyCode(doc.currency);
  issues.info(
    `${doc.number} is billed in ${code} and converted to INR at 1 ${code} = ₹${doc.exchangeRate || "1"} for GST reporting.`,
    doc.number
  );
}

/** A stored amount as the plain number the GST JSON wants: 1234.5, never "1234.50". */
export function amount(value: string | number | null | undefined): number {
  if (typeof value === "number") return Math.round(value * 100) / 100;
  return toPaise(value ?? "0") / 100;
}

/** Paise as a number of rupees. */
export function rupees(paise: number): number {
  return Number(formatPaise(Math.round(paise)));
}

/** A decimal string (rate, quantity) as a number; anything unreadable is 0. */
export function num(value: string | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Rounded to `places` decimals, for quantities (3) and unit prices (3). */
export function round(value: number, places: number): number {
  const f = 10 ** places;
  return Math.round((value + Number.EPSILON) * f) / f;
}

// --- Dates -----------------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(isoDate: string) {
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return { y, m, d };
}

/** "2026-11-14" → "14-11-2026", the GSTR-1 JSON date. */
export function gstr1Date(isoDate: string) {
  const { y, m, d } = parts(isoDate);
  return `${d}-${m}-${y}`;
}

/** "2026-11-14" → "14-Nov-2026", the GSTR-1 Excel template's date. */
export function gstr1ExcelDate(isoDate: string) {
  const { y, m, d } = parts(isoDate);
  return `${d}-${MONTHS[Number(m) - 1] ?? m}-${y}`;
}

/** "2026-11-14" → "14/11/2026", the e-invoice date. */
export function einvoiceDate(isoDate: string) {
  const { y, m, d } = parts(isoDate);
  return `${d}/${m}/${y}`;
}

/** "2026-11-14" → "112026": the return period a document falls in. */
export function returnPeriodOf(isoDate: string) {
  const { y, m } = parts(isoDate);
  return `${m}${y}`;
}

// --- Parties and places ------------------------------------------------------------

export function validGstin(gstin: string | null | undefined): gstin is string {
  return !!gstin && GSTIN_PATTERN.test(gstin.trim().toUpperCase());
}

/** The customer's GSTIN when it is one: what makes a supply B2B. */
export function buyerGstin(doc: Pick<ExportDocument, "customer">): string | null {
  const g = doc.customer.gstin?.trim().toUpperCase() || null;
  return validGstin(g) ? g : null;
}

/** The seller's state: kept on the snapshot, else read from its GSTIN. */
export function sellerState(doc: Pick<ExportDocument, "seller">): string | null {
  return doc.seller.stateCode || stateCodeFromGstin(doc.seller.gstin) || null;
}

/**
 * The names the GSTR-1 Excel template's place-of-supply list uses, where they
 * differ from ours. Anything else is "<code>-<our name>".
 */
const TEMPLATE_STATE_NAMES: Record<string, string> = {
  "01": "Jammu & Kashmir",
  "26": "Dadra & Nagar Haveli & Daman & Diu",
  "35": "Andaman & Nicobar Islands",
};

/** "29-Karnataka", the way the GSTR-1 Excel template writes a place of supply. */
export function templateStateLabel(code: string | null | undefined): string {
  if (!code) return "";
  const name = TEMPLATE_STATE_NAMES[code] ?? gstStateName(code);
  return name ? `${code}-${name}` : code;
}

export function isForeign(code: string | null | undefined) {
  return code === FOREIGN_COUNTRY;
}

// --- Document numbers ------------------------------------------------------------------

/** GSTR-1 and the IRP take 16 characters at most: letters, digits, "/" and "-" (rule 46(b)). */
export function documentNumberProblem(number: string, forEInvoice = false): string | null {
  if (number.length > 16) return `${number} is longer than the 16 characters GST allows in a document number.`;
  if (!/^[A-Za-z0-9/-]+$/.test(number)) {
    return `${number} has characters GST does not allow in a document number. Only letters, digits, "/" and "-" are allowed.`;
  }
  if (forEInvoice && /^[0/-]/.test(number)) {
    return `${number} starts with "${number[0]}"; the IRP needs a document number to start with a letter or a digit from 1 to 9.`;
  }
  return null;
}

// --- HSN, units and rates ---------------------------------------------------------------

/** Digits only: "8471 30" → "847130". */
export function cleanHsn(hsn: string | null | undefined): string {
  return (hsn ?? "").replace(/\D/g, "");
}

/** SAC codes (services) all start with 99. */
export function isServiceHsn(hsn: string | null | undefined): boolean {
  return cleanHsn(hsn).startsWith("99");
}

const UQC_CODES = new Set(UNITS.map((u) => u.code).filter((c) => c !== "EACH"));

/** What older records and hand-typed units mean, as GST unit quantity codes. */
const UNIT_ALIASES: Record<string, string> = {
  EACH: "NOS",
  EA: "NOS",
  NO: "NOS",
  NUMBER: "NOS",
  NUMBERS: "NOS",
  PC: "PCS",
  PIECE: "PCS",
  PIECES: "PCS",
  KG: "KGS",
  KILOGRAM: "KGS",
  KILOGRAMS: "KGS",
  G: "GMS",
  GM: "GMS",
  GRAM: "GMS",
  GRAMS: "GMS",
  L: "LTR",
  LT: "LTR",
  LITRE: "LTR",
  LITER: "LTR",
  LITRES: "LTR",
  ML: "MLT",
  M: "MTR",
  METER: "MTR",
  METRE: "MTR",
  METERS: "MTR",
  CM: "CMS",
  KM: "KME",
  BOXES: "BOX",
  PACK: "PAC",
  PACKS: "PAC",
  PACKET: "PAC",
  SETS: "SET",
  PAIR: "PRS",
  PAIRS: "PRS",
  DOZEN: "DOZ",
  UNIT: "UNT",
  UNITS: "UNT",
  BOTTLE: "BTL",
  ROLL: "ROL",
  SQFT: "SQF",
  SQMT: "SQM",
  TONNE: "TON",
  MT: "MTS",
  HRS: "HRS",
  HR: "HRS",
  HOUR: "HRS",
  HOURS: "HRS",
};

/** The GST unit quantity code for a stored unit, or null when there is none to go by. */
export function uqcOf(unit: string | null | undefined): string | null {
  const u = (unit ?? "").trim().toUpperCase().replace(/\.$/, "");
  if (!u) return null;
  if (UQC_CODES.has(u)) return u;
  return UNIT_ALIASES[u] ?? null;
}

/** "NOS-NUMBERS", the way the GSTR-1 Excel template lists a unit. */
export function uqcTemplateLabel(code: string): string {
  if (code === "NA") return "NA";
  const label = UNITS.find((u) => u.code === code)?.label;
  return label ? `${code}-${label}` : code;
}

/** The rates the GST portal accepts in a return. */
export const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];

export function isGstRate(rate: number) {
  return GST_RATES.includes(rate);
}

// --- Rows: lines and charges together ----------------------------------------------------

/**
 * One taxed row of a document: a line, or a charge (shipping, packing) shown
 * on the bill. GST reports both; a charge has no HSN of its own, so it takes
 * the principal supply's, as an ancillary part of a composite supply does
 * (CGST Act s.8(a)).
 */
export interface TaxRow {
  kind: "line" | "charge";
  name: string;
  description: string | null;
  hsn: string;
  isService: boolean;
  /** The GST unit code; "NA" for a service. */
  uqc: string;
  quantity: number;
  /** Before tax, to three places. */
  unitPrice: number;
  /** Quantity × price before tax, before any discount, in paise. */
  gross: number;
  /** Taken off `gross` before tax: the line discount and its share of the extra discount. */
  discount: number;
  taxable: number;
  rate: number;
  cessRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  /** As chosen on the line; null on charges and on lines that never chose. */
  treatment?: GstTreatment | null;
}

/** The line a charge is filed under: the largest one that has an HSN. */
function principalLine(lines: ExportLine[]): ExportLine | null {
  let best: ExportLine | null = null;
  for (const l of lines) {
    if (!cleanHsn(l.hsn)) continue;
    if (!best || toPaise(l.taxableValue) > toPaise(best.taxableValue)) best = l;
  }
  return best;
}

/** The price before tax of one unit, to three places, for a line priced with or without tax. */
function unitPriceExTax(line: ExportLine): number {
  const price = num(line.unitPrice);
  if (!line.priceIncludesTax) return price;
  const factor = 1 + (num(line.taxRate) + num(line.cessRate)) / 100;
  return round(price / factor, 3);
}

/**
 * Every taxed row of a document, with the facts each GST format reads. Adds
 * a warning for each problem the portal would reject the row for.
 */
export function taxRows(doc: ExportDocument, issues: ExportIssues): TaxRow[] {
  const rows: TaxRow[] = [];
  const where = doc.number;
  const fxRateStr = docInrRate(doc);
  const fxRate = num(fxRateStr) || 1;

  doc.lines.forEach((l, i) => {
    const hsn = cleanHsn(l.hsn);
    const service = isServiceHsn(hsn);
    const label = `Line ${i + 1} (${l.name})`;
    if (!hsn) {
      issues.warn(`${label} has no HSN/SAC code. GST returns need one for every item.`, where);
    } else if (hsn.length < 4 || hsn.length > 8) {
      issues.warn(`${label} has HSN/SAC "${hsn}". It must be 4 to 8 digits.`, where);
    } else if (hsn.length < 6) {
      issues.info(
        `${label} has a ${hsn.length}-digit HSN/SAC. Businesses with turnover above ₹5 crore must report at least 6 digits.`,
        where
      );
    }
    let uqc = service ? (uqcOf(l.unit) ?? "NA") : uqcOf(l.unit);
    if (!uqc) {
      uqc = "OTH";
      issues.warn(`${label} has unit "${l.unit ?? ""}", which is not a GST unit code. It is reported as OTH (others).`, where);
    }
    const rate = num(l.taxRate);
    if (!isGstRate(rate)) issues.warn(`${label} is taxed at ${rate}%, which is not a GST rate.`, where);

    const quantity = round(num(l.quantity), 3);
    const unitPrice = round(unitPriceExTax(l) * fxRate, 3);
    const taxable = scaleToInrPaise(toPaise(l.taxableValue), fxRateStr);
    let gross = Math.round(quantity * unitPrice * 100);
    // A price backed out of a tax-inclusive one can come to a paisa under the
    // taxable value; the discount is never negative.
    if (gross < taxable) gross = taxable;

    rows.push({
      kind: "line",
      name: l.name,
      description: l.description,
      hsn,
      isService: service,
      uqc,
      quantity,
      unitPrice,
      gross,
      discount: gross - taxable,
      taxable,
      rate,
      cessRate: num(l.cessRate),
      cgst: scaleToInrPaise(toPaise(l.cgst), fxRateStr),
      sgst: scaleToInrPaise(toPaise(l.sgst), fxRateStr),
      igst: scaleToInrPaise(toPaise(l.igst), fxRateStr),
      cess: scaleToInrPaise(toPaise(l.cess), fxRateStr),
      treatment: l.gstTreatment ?? null,
    });
  });

  const principal = principalLine(doc.lines);
  for (const c of doc.charges) {
    const hsn = cleanHsn(principal?.hsn);
    const service = isServiceHsn(hsn);
    const amountPaise = scaleToInrPaise(toPaise(c.amount), fxRateStr);
    const taxable = scaleToInrPaise(toPaise(c.taxableValue ?? c.amount), fxRateStr);
    if (hsn) {
      issues.info(
        `The "${c.name}" charge is reported under HSN/SAC ${hsn}, the main item's, as part of a composite supply. Change it in the file if it is billed as a separate supply.`,
        where
      );
    } else {
      issues.warn(`The "${c.name}" charge has no HSN/SAC to report it under: no item on the document has one.`, where);
    }
    rows.push({
      kind: "charge",
      name: c.name,
      description: null,
      hsn,
      // Ancillary charges (freight, packaging, insurance) are services;
      // treating them as services with quantity 1 avoids IRP Error 2150
      // (where goods require TotAmt == Qty * UnitPrice).
      isService: true,
      uqc: "OTH",
      quantity: 1,
      unitPrice: rupees(amountPaise),
      gross: Math.max(amountPaise, taxable),
      discount: Math.max(amountPaise - taxable, 0),
      taxable,
      rate: num(c.taxRate),
      cessRate: 0,
      cgst: scaleToInrPaise(toPaise(c.cgst), fxRateStr),
      sgst: scaleToInrPaise(toPaise(c.sgst), fxRateStr),
      igst: scaleToInrPaise(toPaise(c.igst), fxRateStr),
      cess: 0,
    });
  }
  return rows;
}

export interface RateBucket {
  rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
}

/** Rows added up by rate, lowest first: how GSTR-1 wants an invoice's items. */
export function byRate(rows: TaxRow[]): RateBucket[] {
  const map = new Map<number, RateBucket>();
  for (const r of rows) {
    const b = map.get(r.rate) ?? { rate: r.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
    b.taxable += r.taxable;
    b.cgst += r.cgst;
    b.sgst += r.sgst;
    b.igst += r.igst;
    b.cess += r.cess;
    map.set(r.rate, b);
  }
  return [...map.values()].sort((a, b) => a.rate - b.rate);
}

// --- Addresses ---------------------------------------------------------------------------

export interface SplitAddress {
  addr1: string;
  addr2: string;
  /** The city or town: the last part left once the PIN, state and country are taken out. */
  loc: string;
  pin: number | null;
}

const STATE_OR_COUNTRY = /^(india|bharat)$/i;

/**
 * A free-text address split the way the e-invoice wants it. Addresses are kept
 * as typed, so this is a best guess: the PIN is the last six-digit number that
 * cannot start with 0, and the place is the last part that is not a state.
 */
export function splitAddress(text: string | null | undefined): SplitAddress {
  const raw = (text ?? "").trim();
  if (!raw) return { addr1: "", addr2: "", loc: "", pin: null };

  const pins = [...raw.matchAll(/(?<!\d)([1-9]\d{2})\s?(\d{3})(?!\d)/g)];
  const last = pins.at(-1);
  const pin = last ? Number(`${last[1]}${last[2]}`) : null;
  const withoutPin = last ? raw.slice(0, last.index) + raw.slice((last.index ?? 0) + last[0].length) : raw;

  const segments = withoutPin
    .split(/[\n,]+/)
    .map((s) => s.replace(/[-–\s]+$/g, "").replace(/^[-–\s]+/g, "").trim())
    .filter((s) => s && !STATE_OR_COUNTRY.test(s) && !isStateName(s));

  const loc = segments.length > 1 ? segments[segments.length - 1] : "";
  const body = loc ? segments.slice(0, -1) : segments;
  const [addr1, addr2] = packLines(body.length > 0 ? body : segments, 100);
  return { addr1, addr2, loc: loc.slice(0, 50), pin };
}

function isStateName(s: string) {
  const t = s.toLowerCase().replace(/&/g, "and");
  for (let code = 1; code <= 38; code++) {
    const name = gstStateName(String(code).padStart(2, "0"));
    if (name && name.toLowerCase() === t) return true;
  }
  return false;
}

/** Parts joined with ", " into two lines of at most `max` characters each. */
function packLines(segments: string[], max: number): [string, string] {
  let first = "";
  let second = "";
  for (const s of segments) {
    if (!first) first = s;
    else if (!second && `${first}, ${s}`.length <= max) first = `${first}, ${s}`;
    else second = second ? `${second}, ${s}` : s;
  }
  return [first.slice(0, max), second.slice(0, max)];
}

/** Digits of a phone number, when it is 6 to 12 of them, the e-invoice's limits. */
export function phoneDigits(phone: string | null | undefined): string | undefined {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  return d.length >= 6 && d.length <= 12 ? d : undefined;
}

export function cleanEmail(email: string | null | undefined): string | undefined {
  const e = (email ?? "").trim();
  return e.length >= 6 && e.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : undefined;
}

/** A string with a length limit, or undefined when empty (optional fields are left out). */
export function text(value: string | null | undefined, max: number): string | undefined {
  const t = (value ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : undefined;
}

/** Drops `undefined` keys, so optional fields are left out instead of sent empty. */
export function compact<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}
