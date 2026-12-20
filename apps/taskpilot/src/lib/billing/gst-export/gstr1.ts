/**
 * GSTR-1: the return of outward supplies, as the GST portal takes it.
 *
 * Documents are sorted into the return's tables the way the portal does:
 *
 *  - b2b    (4A/4B)  invoices to a registered buyer (a valid GSTIN), reverse charge included
 *  - b2cl   (5)      inter-State invoices to an unregistered buyer above ₹1 lakh
 *                    (₹2.5 lakh before August 2024, rule 59(4) as amended by N/N 12/2024-CT)
 *  - b2cs   (7)      every other sale to an unregistered buyer, added up by place of supply and rate
 *  - exp    (6A)     exports, with IGST (WPAY) or under LUT/bond (WOPAY)
 *  - cdnr   (9B)     credit and debit notes to a registered buyer
 *  - cdnur  (9B)     notes on a B2CL invoice or an export
 *  - nil    (8)      nil-rated lines and bills of supply (exempt)
 *  - hsn    (12)     HSN summary, split into B2B and B2C since GSTR-1 phase III
 *  - doc_issue (13)  the number ranges issued, with the cancelled ones counted
 *
 * A note on a B2CS invoice has no table of its own: it is netted into B2CS,
 * negative for a credit note. The builder works out one register from the
 * documents, and the JSON and Excel files are both drawn from it, so the two
 * downloads never disagree.
 */

import { challanInfo, type ChallanNature } from "../challan";
import { toPaise } from "../calc";
import { gstinCheckChar, gstinChecksumOk } from "@/lib/gstin";
import { isExport } from "../supply";
import { DOC_TYPE_LABEL } from "../types";
import {
  ExportIssues,
  GstExportError,
  buyerGstin,
  byRate,
  documentNumberProblem,
  gstr1Date,
  noteForeignConversion,
  returnPeriodOf,
  rupees,
  sellerState,
  taxRows,
  toInrPaise,
  type ExportDocument,
  type ExportIssue,
  type RateBucket,
  type TaxRow,
} from "./common";

/** The schema version written into the file, as the GST offline tool writes it. */
export const GSTR1_JSON_VERSION = "GST3.2.2";

/** B2CL: inter-State invoices to unregistered buyers above this are reported one by one. */
export function b2clLimitPaise(issueDate: string): number {
  return (issueDate >= "2024-08-01" ? 100_000 : 250_000) * 100;
}

export type InvoiceSection = "b2b" | "b2cl" | "b2cs" | "exp" | "nil";
export type NoteSection = "cdnr" | "cdnur" | "b2cs" | "nil";

/** Which table an invoice belongs in. */
export function invoiceSection(facts: {
  supplyType: ExportDocument["supplyType"];
  isInterstate: boolean;
  total: string;
  currency?: string;
  exchangeRate?: string;
  issueDate: string;
  registeredBuyer: boolean;
}): InvoiceSection {
  if (facts.supplyType === "bill_of_supply") return "nil";
  if (isExport(facts.supplyType)) return "exp";
  if (facts.registeredBuyer) return "b2b";
  if (facts.isInterstate && toInrPaise(facts, facts.total) > b2clLimitPaise(facts.issueDate)) return "b2cl";
  return "b2cs";
}

/** The invoice a note adjusts decides where the note goes: its own facts, if that invoice is not known. */
function originalSection(doc: ExportDocument, issues: ExportIssues): InvoiceSection {
  const registeredBuyer = !!buyerGstin(doc);
  if (!doc.adjusts) {
    issues.warn(
      `${doc.number} does not say which invoice it adjusts, so it is reported by its own value.`,
      doc.number
    );
    return invoiceSection({ ...doc, registeredBuyer });
  }
  return invoiceSection({ ...doc.adjusts, registeredBuyer });
}

export function noteSection(original: InvoiceSection): NoteSection {
  if (original === "b2b") return "cdnr";
  if (original === "b2cl" || original === "exp") return "cdnur";
  return original;
}

// --- The register -----------------------------------------------------------------

export interface Gstr1Entry {
  section: "b2b" | "b2cl" | "exp" | "cdnr" | "cdnur";
  docType: ExportDocument["docType"];
  ctin: string | null;
  receiverName: string;
  number: string;
  issueDate: string;
  /** Invoice or note value, in paise. */
  value: number;
  pos: string;
  reverseCharge: boolean;
  /** exp: WPAY or WOPAY. cdnur: B2CL, EXPWP or EXPWOP. */
  subType: string | null;
  /** cdnr, cdnur: C or D. */
  noteType: "C" | "D" | null;
  buckets: RateBucket[];
}

export interface B2csRow {
  splyTy: "INTER" | "INTRA";
  pos: string;
  rate: number;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}

export type NilSupplyType = "INTRB2B" | "INTRAB2B" | "INTRB2C" | "INTRAB2C";

export interface NilRow {
  splyTy: NilSupplyType;
  nil: number;
  exempt: number;
  nonGst: number;
}

export interface HsnRow {
  hsn: string;
  desc: string;
  uqc: string;
  qty: number;
  /** Taxable value plus tax, in paise. */
  value: number;
  rate: number;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
}

/**
 * 1: invoices for outward supply. 4: debit notes. 5: credit notes. 9–12:
 * delivery challans, by why the goods moved (job work, on approval, liquid
 * gas, any other reason than by way of supply).
 */
export type DocNature = 1 | 4 | 5 | ChallanNature;

export const DOC_NATURE_LABEL: Record<DocNature, string> = {
  1: "Invoices for outward supply",
  4: "Debit Note",
  5: "Credit Note",
  9: "Delivery Challan for job work",
  10: "Delivery Challan for supply on approval",
  11: "Delivery Challan in case of liquid gas",
  12: "Delivery Challan in cases other than by way of supply (excluding at S no. 9 to 11)",
};

export interface DocIssueRow {
  nature: DocNature;
  from: string;
  to: string;
  total: number;
  cancelled: number;
}

/** One line of the readable register: what each document put where. */
export interface RegisterLine {
  number: string;
  docType: ExportDocument["docType"];
  issueDate: string;
  status: string;
  customer: string;
  gstin: string;
  pos: string;
  section: string;
  row: TaxRow;
}

export interface Gstr1Register {
  gstin: string;
  fp: string;
  entries: Gstr1Entry[];
  b2cs: B2csRow[];
  nil: NilRow[];
  hsnB2b: HsnRow[];
  hsnB2c: HsnRow[];
  docIssue: DocIssueRow[];
  lines: RegisterLine[];
}

export interface Gstr1Options {
  /** The GSTIN the return is for. Documents issued under another are left out. */
  gstin: string;
  /** MMYYYY; the last month of the quarter for a quarterly return. */
  fp: string;
  /** One document, downloaded from its page: anything that stops it is an error. */
  single?: boolean;
}

function docNature(doc: Pick<ExportDocument, "docType" | "challanType">): DocNature | null {
  if (doc.docType === "invoice") return 1;
  if (doc.docType === "debit_note") return 4;
  if (doc.docType === "credit_note") return 5;
  if (doc.docType === "delivery_challan") return challanInfo(doc.challanType).nature;
  return null;
}

/** Why a document cannot go in a return at all, or null when it can. */
function notReportable(doc: ExportDocument, gstin: string): string | null {
  if (doc.docType === "quotation") return "A quotation is not a supply, so it is not reported in GSTR-1.";
  if (doc.status === "draft") return "A draft has no number yet. Issue it before downloading it for GST.";
  if (!doc.seller.gstin) return "This document was issued without a GSTIN, so there is no GSTR-1 to report it in.";
  if (doc.seller.gstin.toUpperCase() !== gstin.toUpperCase()) {
    return `${doc.number} was issued under ${doc.seller.gstin}, not ${gstin}.`;
  }
  return null;
}

/** Works out the GSTR-1 tables from issued invoices and notes. */
export function buildGstr1Register(
  docs: ExportDocument[],
  options: Gstr1Options
): { register: Gstr1Register; issues: ExportIssue[] } {
  const issues = new ExportIssues();
  const gstin = options.gstin.toUpperCase();
  if (!gstinChecksumOk(gstin)) {
    issues.warn(
      `Your GSTIN ${gstin} fails the GSTIN check, so the portal will reject this file. Correct it in the organization profile.`
    );
  }
  const entries: Gstr1Entry[] = [];
  const b2cs = new Map<string, B2csRow>();
  const nil = new Map<NilSupplyType, NilRow>();
  const hsnB2b = new Map<string, HsnRow>();
  const hsnB2c = new Map<string, HsnRow>();
  const series = new Map<string, { nature: DocNature; docs: ExportDocument[] }>();
  const lines: RegisterLine[] = [];

  for (const doc of docs) {
    const problem = notReportable(doc, gstin);
    if (problem) {
      if (options.single) issues.error(problem, doc.number);
      continue;
    }

    // Table 13 counts every number issued, cancelled ones too.
    const nature = docNature(doc);
    if (nature) {
      const key = `${nature}|${doc.prefixId ?? ""}|${doc.suffixId ?? ""}|${doc.fy}`;
      const s = series.get(key) ?? { nature, docs: [] };
      s.docs.push(doc);
      series.set(key, s);
    }
    // A challan is not a supply on its own: it is only counted in Table 13.
    if (doc.docType === "delivery_challan") {
      if (options.single) {
        issues.error(
          `${doc.number} is a delivery challan. It has no row in GSTR-1's supply tables; it is only counted under Documents issued.`,
          doc.number
        );
      }
      continue;
    }
    if (doc.status === "cancelled") {
      if (options.single) {
        issues.error(
          `${doc.number} is cancelled. A cancelled document is not reported in GSTR-1; it is only counted as cancelled under Documents issued.`,
          doc.number
        );
      }
      continue;
    }
    if (options.single && returnPeriodOf(doc.issueDate) !== options.fp) {
      issues.warn(`${doc.number} is dated outside the return period ${options.fp}.`, doc.number);
    }
    addDocument(doc, { entries, b2cs, nil, hsnB2b, hsnB2c, lines, issues });
  }

  if (issues.hasErrors) throw new GstExportError(issues.errors());

  const docIssue: DocIssueRow[] = [...series.values()]
    .map(({ nature, docs: inSeries }) => {
      const sorted = [...inSeries].sort((a, b) => a.sequence - b.sequence || a.number.localeCompare(b.number));
      return {
        nature,
        from: sorted[0].number,
        to: sorted[sorted.length - 1].number,
        total: sorted.length,
        cancelled: sorted.filter((d) => d.status === "cancelled").length,
      };
    })
    .sort((a, b) => a.nature - b.nature || a.from.localeCompare(b.from));

  if (options.single) {
    issues.info(
      "This file has only this document. On the portal, B2CS, HSN and document summaries from an upload replace what is already there for the same rate, state or HSN, so file the month from Billing → GST returns rather than one document at a time."
    );
  }

  return {
    register: {
      gstin,
      fp: options.fp,
      entries,
      b2cs: [...b2cs.values()].sort((a, b) => a.pos.localeCompare(b.pos) || a.rate - b.rate),
      nil: [...nil.values()],
      hsnB2b: [...hsnB2b.values()].sort(hsnOrder),
      hsnB2c: [...hsnB2c.values()].sort(hsnOrder),
      docIssue,
      lines,
    },
    issues: issues.notes(),
  };
}

function hsnOrder(a: HsnRow, b: HsnRow) {
  return a.hsn.localeCompare(b.hsn) || a.rate - b.rate || a.uqc.localeCompare(b.uqc);
}

interface Acc {
  entries: Gstr1Entry[];
  b2cs: Map<string, B2csRow>;
  nil: Map<NilSupplyType, NilRow>;
  hsnB2b: Map<string, HsnRow>;
  hsnB2c: Map<string, HsnRow>;
  lines: RegisterLine[];
  issues: ExportIssues;
}

function addDocument(doc: ExportDocument, acc: Acc) {
  const { issues } = acc;
  const where = doc.number;
  const isNote = doc.docType === "credit_note" || doc.docType === "debit_note";
  const sign = doc.docType === "credit_note" ? -1 : 1;
  const ctin = buyerGstin(doc);

  const numberProblem = documentNumberProblem(doc.number);
  if (numberProblem) issues.warn(numberProblem, where);
  if (doc.customer.gstin?.trim() && !ctin) {
    issues.warn(
      `The customer's GSTIN "${doc.customer.gstin}" is not a valid GSTIN, so this is reported as a sale to an unregistered buyer.`,
      where
    );
  }
  const checkChar = ctin ? gstinCheckChar(ctin.slice(0, 14)) : null;
  if (ctin && checkChar !== ctin.charAt(14)) {
    issues.warn(
      `The customer's GSTIN ${ctin} fails the GSTIN check (its last character would be ${checkChar}), so the portal will reject it. Correct the GSTIN on the customer and on this document.`,
      where
    );
  }
  if (doc.supplyType === "reverse_charge" && !ctin) {
    issues.warn("Reverse charge applies to supplies to registered buyers, but this customer has no GSTIN.", where);
  }

  const pos = doc.placeOfSupply || sellerState(doc) || "";
  if (!doc.placeOfSupply) issues.warn("No place of supply is set; the seller's state is reported.", where);

  const original = isNote ? originalSection(doc, issues) : invoiceSection({ ...doc, registeredBuyer: !!ctin });
  const section = isNote ? noteSection(original) : original;
  const hsn = original === "b2b" ? acc.hsnB2b : acc.hsnB2c;

  const rows = taxRows(doc, issues);
  noteForeignConversion(doc, issues);
  const rowsTotal = rows.reduce((s, r) => s + r.taxable, 0);
  const docTaxableInr = toInrPaise(doc, doc.taxableTotal);
  if (Math.abs(rowsTotal - docTaxableInr) > 100) {
    issues.warn(
      `The items add up to a taxable value of ₹${rupees(rowsTotal)}, but the document says ₹${rupees(docTaxableInr)}.`,
      where
    );
  }

  // Nil-rated, exempt and non-GST lines go to table 8, not with the taxed
  // ones. A line's own treatment decides; one that never chose is nil-rated
  // at 0%, exempt on a bill of supply, and zero-rated on an export.
  const exempt = section === "nil";
  const zeroRated = isExport(doc.supplyType);
  const untaxed = (r: TaxRow) =>
    r.treatment === "nil" || r.treatment === "exempt" || r.treatment === "non_gst";
  const inTable8 = (r: TaxRow) =>
    exempt || untaxed(r) || (r.treatment !== "taxable" && !zeroRated && r.rate === 0);
  const taxed = rows.filter((r) => !inTable8(r) && (zeroRated || r.rate > 0 || r.treatment === "taxable"));
  const nilRows = rows.filter(inTable8);
  const columnOf = (r: TaxRow): "nil" | "exempt" | "nonGst" =>
    r.treatment === "non_gst" ? "nonGst" : r.treatment === "exempt" ? "exempt" : r.treatment === "nil" ? "nil" : exempt ? "exempt" : "nil";

  for (const r of rows) {
    addHsn(hsn, r, sign);
    acc.lines.push({
      number: doc.number,
      docType: doc.docType,
      issueDate: doc.issueDate,
      status: doc.status,
      customer: doc.customer.name,
      gstin: ctin ?? "",
      pos,
      section: nilRows.includes(r) ? "nil" : section,
      row: r,
    });
  }

  if (nilRows.length > 0) {
    const splyTy: NilSupplyType = `${doc.isInterstate ? "INTR" : "INTRA"}${ctin ? "B2B" : "B2C"}` as NilSupplyType;
    const n = acc.nil.get(splyTy) ?? { splyTy, nil: 0, exempt: 0, nonGst: 0 };
    for (const r of nilRows) n[columnOf(r)] += r.taxable * sign;
    acc.nil.set(splyTy, n);
    // Only worth saying when a line left it to the default.
    if (exempt && nilRows.some((r) => !r.treatment)) {
      issues.info(
        "A bill of supply is reported as an exempt supply in table 8. If an item is nil-rated or non-GST, set that on the item (GST treatment) and it is reported in that column.",
        where
      );
    }
  }

  if (taxed.length === 0) return;
  const buckets = byRate(taxed);

  if (section === "b2cs") {
    for (const b of buckets) {
      const splyTy = doc.isInterstate ? "INTER" : "INTRA";
      const key = `${splyTy}|${pos}|${b.rate}`;
      const row = acc.b2cs.get(key) ?? { splyTy, pos, rate: b.rate, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 };
      row.taxable += b.taxable * sign;
      row.igst += b.igst * sign;
      row.cgst += b.cgst * sign;
      row.sgst += b.sgst * sign;
      row.cess += b.cess * sign;
      acc.b2cs.set(key, row);
    }
    if (isNote) {
      issues.info(
        `A ${DOC_TYPE_LABEL[doc.docType].toLowerCase()} on a B2C (small) invoice is netted into the B2CS table${sign < 0 ? " as a negative amount" : ""}.`,
        where
      );
    }
    return;
  }

  if (section === "exp" || (section === "cdnur" && original === "exp")) {
    issues.info(
      "Add the port code, shipping bill number and shipping bill date for this export on the portal or in the offline tool once you have them.",
      where
    );
  }

  const exportType = doc.supplyType === "export_igst" ? "WPAY" : "WOPAY";
  acc.entries.push({
    section: section as Gstr1Entry["section"],
    docType: doc.docType,
    ctin,
    receiverName: doc.customer.name,
    number: doc.number,
    issueDate: doc.issueDate,
    value: toInrPaise(doc, doc.total),
    pos,
    reverseCharge: doc.supplyType === "reverse_charge",
    subType:
      section === "exp"
        ? exportType
        : section === "cdnur"
          ? original === "exp"
            ? exportType === "WPAY"
              ? "EXPWP"
              : "EXPWOP"
            : "B2CL"
          : null,
    noteType: isNote ? (doc.docType === "credit_note" ? "C" : "D") : null,
    buckets,
  });
}

function addHsn(map: Map<string, HsnRow>, r: TaxRow, sign: number) {
  const key = `${r.hsn}|${r.uqc}|${r.rate}`;
  const row =
    map.get(key) ??
    ({ hsn: r.hsn, desc: r.name.slice(0, 30), uqc: r.uqc, qty: 0, value: 0, rate: r.rate, taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 } satisfies HsnRow);
  // Services are reported without a quantity.
  if (r.uqc !== "NA") row.qty = Math.round((row.qty + r.quantity * sign) * 1000) / 1000;
  const tax = r.igst + r.cgst + r.sgst + r.cess;
  row.value += (r.taxable + tax) * sign;
  row.taxable += r.taxable * sign;
  row.igst += r.igst * sign;
  row.cgst += r.cgst * sign;
  row.sgst += r.sgst * sign;
  row.cess += r.cess * sign;
  map.set(key, row);
}

// --- JSON ----------------------------------------------------------------------------

function itmDet(b: RateBucket, withSplit: boolean) {
  return withSplit
    ? { txval: rupees(b.taxable), rt: b.rate, iamt: rupees(b.igst), camt: rupees(b.cgst), samt: rupees(b.sgst), csamt: rupees(b.cess) }
    : { txval: rupees(b.taxable), rt: b.rate, iamt: rupees(b.igst), csamt: rupees(b.cess) };
}

function numberedItems(buckets: RateBucket[], withSplit: boolean) {
  return buckets.map((b, i) => ({ num: i + 1, itm_det: itmDet(b, withSplit) }));
}

function groupBy<T, K>(items: T[], key: (t: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    map.set(k, [...(map.get(k) ?? []), item]);
  }
  return map;
}

/** The GSTR-1 JSON the portal's "Prepare offline → Upload" takes. Empty tables are left out. */
export function gstr1Json(register: Gstr1Register) {
  const out: Record<string, unknown> = {
    gstin: register.gstin,
    fp: register.fp,
    version: GSTR1_JSON_VERSION,
    hash: "hash",
  };
  const of = (section: Gstr1Entry["section"]) => register.entries.filter((e) => e.section === section);

  const b2b = of("b2b");
  if (b2b.length > 0) {
    out.b2b = [...groupBy(b2b, (e) => e.ctin).entries()].map(([ctin, invs]) => ({
      ctin,
      inv: invs.map((e) => ({
        inum: e.number,
        idt: gstr1Date(e.issueDate),
        val: rupees(e.value),
        pos: e.pos,
        rchrg: e.reverseCharge ? "Y" : "N",
        inv_typ: "R",
        itms: numberedItems(e.buckets, true),
      })),
    }));
  }

  const b2cl = of("b2cl");
  if (b2cl.length > 0) {
    out.b2cl = [...groupBy(b2cl, (e) => e.pos).entries()].map(([pos, invs]) => ({
      pos,
      inv: invs.map((e) => ({
        inum: e.number,
        idt: gstr1Date(e.issueDate),
        val: rupees(e.value),
        itms: numberedItems(e.buckets, false),
      })),
    }));
  }

  const exp = of("exp");
  if (exp.length > 0) {
    out.exp = [...groupBy(exp, (e) => e.subType).entries()].map(([expTyp, invs]) => ({
      exp_typ: expTyp,
      inv: invs.map((e) => ({
        inum: e.number,
        idt: gstr1Date(e.issueDate),
        val: rupees(e.value),
        itms: numberedItems(e.buckets, false),
      })),
    }));
  }

  if (register.b2cs.length > 0) {
    out.b2cs = register.b2cs.map((r) => ({
      sply_ty: r.splyTy,
      pos: r.pos,
      typ: "OE",
      txval: rupees(r.taxable),
      rt: r.rate,
      ...(r.splyTy === "INTER" ? { iamt: rupees(r.igst) } : { camt: rupees(r.cgst), samt: rupees(r.sgst) }),
      csamt: rupees(r.cess),
    }));
  }

  const cdnr = of("cdnr");
  if (cdnr.length > 0) {
    out.cdnr = [...groupBy(cdnr, (e) => e.ctin).entries()].map(([ctin, notes]) => ({
      ctin,
      nt: notes.map((e) => ({
        ntty: e.noteType,
        nt_num: e.number,
        nt_dt: gstr1Date(e.issueDate),
        val: rupees(e.value),
        pos: e.pos,
        rchrg: e.reverseCharge ? "Y" : "N",
        inv_typ: "R",
        itms: numberedItems(e.buckets, true),
      })),
    }));
  }

  const cdnur = of("cdnur");
  if (cdnur.length > 0) {
    out.cdnur = cdnur.map((e) => ({
      typ: e.subType,
      ntty: e.noteType,
      nt_num: e.number,
      nt_dt: gstr1Date(e.issueDate),
      val: rupees(e.value),
      ...(e.subType === "B2CL" ? { pos: e.pos } : {}),
      itms: numberedItems(e.buckets, false),
    }));
  }

  if (register.nil.length > 0) {
    out.nil = {
      inv: register.nil.map((n) => ({
        sply_ty: n.splyTy,
        nil_amt: rupees(n.nil),
        expt_amt: rupees(n.exempt),
        ngsup_amt: rupees(n.nonGst),
      })),
    };
  }

  const hsnRows = (rows: HsnRow[]) =>
    rows.map((h, i) => ({
      num: i + 1,
      hsn_sc: h.hsn,
      desc: h.desc,
      uqc: h.uqc,
      qty: h.qty,
      rt: h.rate,
      txval: rupees(h.taxable),
      iamt: rupees(h.igst),
      camt: rupees(h.cgst),
      samt: rupees(h.sgst),
      csamt: rupees(h.cess),
    }));
  if (register.hsnB2b.length > 0 || register.hsnB2c.length > 0) {
    out.hsn = {
      ...(register.hsnB2b.length > 0 ? { hsn_b2b: hsnRows(register.hsnB2b) } : {}),
      ...(register.hsnB2c.length > 0 ? { hsn_b2c: hsnRows(register.hsnB2c) } : {}),
    };
  }

  if (register.docIssue.length > 0) {
    out.doc_issue = {
      doc_det: [...groupBy(register.docIssue, (d) => d.nature).entries()].map(([nature, rows]) => ({
        doc_num: nature,
        docs: rows.map((d, i) => ({
          num: i + 1,
          from: d.from,
          to: d.to,
          totnum: d.total,
          cancel: d.cancelled,
          net_issue: d.total - d.cancelled,
        })),
      })),
    };
  }
  return out;
}

/** "2026-11" with `months` 1 or 3 → its return period and the dates it covers. */
export function returnPeriod(period: string, months: 1 | 3): { fp: string; from: string; to: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || year < 2017 || year > 2100) return null;
  // Quarterly returns (QRMP) follow the financial year: Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar.
  if (months === 3 && month % 3 !== 1) return null;
  const startIdx = year * 12 + (month - 1);
  const endIdx = startIdx + months - 1;
  const ey = Math.floor(endIdx / 12);
  const em = (endIdx % 12) + 1;
  const lastDay = new Date(Date.UTC(ey, em, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    fp: `${pad(em)}${ey}`,
    from: `${year}-${pad(month)}-01`,
    to: `${ey}-${pad(em)}-${pad(lastDay)}`,
  };
}
