/**
 * What a printed document shows, worked out once from the document and the
 * template's options. Every layout renders from this, so a block hidden by an
 * option is hidden the same way on every layout, on the gallery card and on
 * the bill. No React here; amounts are the stored ones, never recomputed.
 */

import { formatCurrency } from "@/lib/format-currency";
import { amountInWords, computeLine, convertAmountToInr, formatPaise, toPaise } from "@/lib/billing/calc";
import { CHALLAN_COPY_LABELS, challanInfo, transportDocLabel, transportModeLabel } from "@/lib/billing/challan";
import { DEFAULT_CURRENCY, isForeignCurrency, normalizeCurrencyCode } from "@/lib/billing/currencies";
import { printedValue } from "@/lib/billing/custom-fields";
import { gstStateLabel } from "@/lib/billing/gst-states";
import {
  REVERSE_CHARGE_LINE,
  chargesNoTax,
  exportDeclaration,
  invoiceTitle,
  isExport,
} from "@/lib/billing/supply";
import type { BaseTemplateId, ColumnKey, ResolvedTemplate, TemplateOptions } from "@/lib/billing/templates";
import {
  balanceDue,
  isChallan,
  isNote,
  paymentModeLabel,
  type BillingDocument,
  type BillingLine,
} from "@/lib/billing/types";
import { formatDate } from "../format";

/** Which copy a printed invoice is, as GST rules ask it to say. */
export const COPY_LABELS = {
  original: "ORIGINAL FOR RECIPIENT",
  transport: "DUPLICATE FOR TRANSPORTER",
  supplier: "TRIPLICATE FOR SUPPLIER",
} as const;

export type CopyKind = keyof typeof COPY_LABELS;

/** The words a copy prints under: a challan's copies are for the consignee, transporter and consigner (Rule 55(2)). */
export function copyLabelFor(docType: string, copy: CopyKind): string {
  return isChallan(docType) ? CHALLAN_COPY_LABELS[copy] : COPY_LABELS[copy];
}

/** Documents printed in copies once issued: an invoice (Rule 48), a delivery challan (Rule 55). */
export function printsCopies(doc: { docType: string; status: string }): boolean {
  return (doc.docType === "invoice" || isChallan(doc.docType)) && doc.status !== "draft";
}

/** "original,transport" from a query string, as the copies it names. */
export function parseCopies(value: string | null | undefined): CopyKind[] {
  const asked = new Set((value ?? "").split(","));
  return (Object.keys(COPY_LABELS) as CopyKind[]).filter((k) => asked.has(k));
}

const decimalFormatters = new Map<string, Intl.NumberFormat>();

function decimals(places: number, currency: string = DEFAULT_CURRENCY) {
  const code = normalizeCurrencyCode(currency);
  const key = `${code}:${places}`;
  let fmt = decimalFormatters.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(code === DEFAULT_CURRENCY ? "en-IN" : "en-US", {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    });
    decimalFormatters.set(key, fmt);
  }
  return fmt;
}

/** An amount as it prints: "1,23,456.50" for INR, "123,456.50" for other currencies. */
export function amount(value: string | number, currency: string = DEFAULT_CURRENCY): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? decimals(2, currency).format(n) : String(value);
}

function paise(p: number, currency: string = DEFAULT_CURRENCY) {
  return amount(formatPaise(p), currency);
}

/** A label and value, for the meta grid and the custom fields. */
export interface MetaRow {
  label: string;
  value: string;
}

export interface SumRowModel {
  label: string;
  value: string;
  /** Printed as "-1,000.00". */
  negative?: boolean;
  emphasis?: "total" | "due";
}

export interface LineCell {
  key: string;
  value: string;
  /** Smaller text under the value. */
  sub?: string[];
}

export type ColumnId = ColumnKey | "index" | "image" | "period";

export interface ColumnModel {
  id: ColumnId;
  label: string;
  align: "left" | "right" | "center";
}

export interface LineRowModel {
  id: string;
  /** A heading row above this line, when a new section starts here. */
  section: string | null;
  index: number;
  name: string;
  description: string | null;
  fields: MetaRow[];
  imageUrl: string | null;
  period: string;
  hsn: string;
  qty: string;
  rate: string;
  rateNote: string | null;
  discount: string;
  taxable: string;
  taxableNote: string | null;
  tax: string;
  taxNote: string;
  total: string;
}

export interface HsnRowModel {
  key: string;
  hsn: string;
  rate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}

export interface PartyModel {
  heading: string;
  name: string;
  lines: string[];
  gstin: string | null;
}

export interface SheetModel {
  baseId: BaseTemplateId;
  options: TemplateOptions;
  accent: string;
  title: string;
  declaration: string | null;
  copyLabel: string | null;
  number: string;
  status: "draft" | "cancelled" | "issued";
  seller: {
    show: boolean;
    name: string;
    brand: string | null;
    logoUrl: string | null;
    lines: string[];
    gstin: string | null;
    pan: string | null;
  };
  /** Bill to, then ship to when there is one, then dispatch from when shown. */
  parties: PartyModel[];
  billTo: PartyModel;
  shipTo: PartyModel | null;
  dispatchFrom: PartyModel | null;
  meta: MetaRow[];
  notice: string | null;
  columns: ColumnModel[];
  lines: LineRowModel[];
  totalItems: string;
  showTax: boolean;
  interstate: boolean;
  hasCess: boolean;
  hsnRows: HsnRowModel[];
  totals: SumRowModel[];
  payments: string[];
  amountInWords: string;
  bank: { rows: MetaRow[]; upi: string | null } | null;
  notes: string | null;
  terms: string | null;
  signatureUrl: string | null;
  signatory: string;
  receiverSignature: boolean;
  /** Printed above the receiver's signature: what signing says. */
  receiverNote: string | null;
  footerText: string;
  watermark: string;
}

/**
 * A UPI link any payments app can scan, for the balance still due. Each value
 * is percent-encoded: URLSearchParams writes spaces as "+", which some UPI
 * apps show as a literal plus in the payee name.
 */
export function upiLink(upiId: string, payee: string, value: string, note: string) {
  const params: [string, string][] = [
    ["pa", upiId],
    ["pn", payee],
    ["cu", "INR"],
    ["tn", note],
  ];
  if (Number(value) > 0) params.push(["am", Number(value).toFixed(2)]);
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/**
 * The part of the extra discount a line took, before tax: its taxable value
 * without the discount, less what was saved. Zero on documents from before the
 * discount came off before tax.
 */
function extraShare(line: BillingLine, interstate: boolean) {
  return Math.max(0, toPaise(computeLine(line, interstate).taxableValue) - toPaise(line.taxableValue));
}

function documentTitle(doc: BillingDocument) {
  if (doc.docType === "quotation") return "Quotation";
  if (doc.docType === "credit_note") return "Credit note";
  if (doc.docType === "debit_note") return "Debit note";
  if (isChallan(doc.docType)) return "Delivery challan";
  return invoiceTitle(doc.supplyType);
}

function quantityText(q: string, threeDecimals: boolean) {
  const n = Number(q);
  if (!Number.isFinite(n)) return q;
  return threeDecimals ? n.toFixed(3) : String(Number(n.toFixed(3)));
}

/** The layouts whose structure fixes a column regardless of the options. */
function layoutColumns(base: BaseTemplateId) {
  return {
    forceDiscount: base === "mrp_discount",
    period: base === "service_2",
  };
}

export function buildSheetModel(
  doc: BillingDocument,
  template: ResolvedTemplate,
  copy?: CopyKind
): SheetModel {
  const { display, branding } = template.options;
  const labels = branding.columnLabels;
  const fixed = layoutColumns(template.baseId);
  const seller = doc.seller;
  const buyer = doc.customer;
  const draft = doc.status === "draft";
  const isInvoice = doc.docType === "invoice";
  const challan = isChallan(doc.docType);
  const purpose = challan ? challanInfo(doc.challanType) : null;
  const interstate = doc.isInterstate || isExport(doc.supplyType);
  const showTax = !chargesNoTax(doc.supplyType);
  const hasCess = toPaise(doc.cessTotal) !== 0;
  const currency = normalizeCurrencyCode(doc.currency);
  const foreign = isForeignCurrency(currency);
  const exchangeRate = doc.exchangeRate || "1";
  const due = balanceDue(doc);
  const t = doc.transport;

  // --- Parties -------------------------------------------------------------
  const billTo: PartyModel = {
    // Rule 55(1)(iii): the consignee, who may not be a buyer at all.
    heading: challan ? "Consignee" : "Bill to",
    name: buyer.name,
    lines: [
      buyer.contactName ?? "",
      buyer.address ?? "",
      [buyer.phone, buyer.email].filter(Boolean).join(" · "),
      // Rule 46(e) and (f): the state and its code, for the buyer and for where goods go.
      buyer.stateCode ? `State: ${gstStateLabel(buyer.stateCode)}` : "",
    ].filter(Boolean),
    gstin: buyer.gstin ?? null,
  };
  const shipTo: PartyModel | null = doc.shipTo
    ? {
        heading: challan ? "Deliver to" : "Ship to",
        name: doc.shipTo.name,
        lines: [
          doc.shipTo.address ?? "",
          doc.shipTo.phone ?? "",
          doc.shipTo.stateCode ? `State: ${gstStateLabel(doc.shipTo.stateCode)}` : "",
        ].filter(Boolean),
        gstin: null,
      }
    : null;
  // A challan says where the goods leave from whenever it is known.
  const dispatchFrom: PartyModel | null =
    (display.showDispatchAddress || challan) && seller.dispatchAddress
      ? { heading: "Dispatch from", name: seller.name, lines: [seller.dispatchAddress], gstin: null }
      : null;

  // --- Meta ----------------------------------------------------------------
  const dateLabel =
    doc.docType === "quotation"
      ? "Quotation date"
      : isNote(doc.docType)
        ? "Note date"
        : challan
          ? "Challan date"
          : "Invoice date";
  const meta: MetaRow[] = [{ label: dateLabel, value: formatDate(doc.issueDate) }];
  if (purpose) {
    meta.push({ label: "Purpose", value: purpose.label });
    if (doc.returnable && doc.dueDate) meta.push({ label: "Return by", value: formatDate(doc.dueDate) });
  } else if (doc.dueDate && display.showDueDate && !isNote(doc.docType)) {
    meta.push({ label: isInvoice ? "Due date" : "Valid till", value: formatDate(doc.dueDate) });
  }
  if (doc.placeOfSupply) meta.push({ label: "Place of supply", value: gstStateLabel(doc.placeOfSupply) });
  if (foreign) {
    meta.push({ label: "Currency", value: `${currency} (1 ${currency} = ₹${exchangeRate})` });
  }
  if (doc.supplyType === "reverse_charge") meta.push({ label: "Reverse charge", value: "Yes" });
  if (doc.adjusts) {
    meta.push({ label: "Against invoice", value: `${doc.adjusts.number} dated ${formatDate(doc.adjusts.issueDate)}` });
  }
  if (doc.noteReason) meta.push({ label: "Reason", value: doc.noteReason });
  if (doc.reference) meta.push({ label: "Reference", value: doc.reference });
  if (doc.convertedFrom?.docType === "delivery_challan") {
    meta.push({
      label: "Delivery challan",
      value: `${doc.convertedFrom.number} dated ${formatDate(doc.convertedFrom.issueDate)}`,
    });
  }
  if (doc.supplyType === "export_lut" && doc.lutReference) {
    meta.push({ label: "LUT or bond reference", value: doc.lutReference });
  }
  // A challan is about the movement, so its transport details always print.
  const shows = (option: boolean) => option || challan;
  if (t?.ewayBillNumber && shows(display.showEwayBillNumber)) meta.push({ label: "E-way bill number", value: t.ewayBillNumber });
  if (t?.ewayBillDate && shows(display.showEwayBillDate)) meta.push({ label: "E-way bill date", value: formatDate(t.ewayBillDate) });
  const mode = transportModeLabel(t?.mode);
  if (mode && shows(display.showTransporter)) meta.push({ label: "Mode of transport", value: mode });
  if (t?.vehicleNumber && shows(display.showVehicleNumber)) meta.push({ label: "Vehicle number", value: t.vehicleNumber });
  if ((t?.transporterName || t?.transporterId) && shows(display.showTransporter)) {
    meta.push({ label: "Transporter", value: [t?.transporterName, t?.transporterId].filter(Boolean).join(" · ") });
  }
  if (t?.transportDocNumber && shows(display.showTransporter)) {
    meta.push({
      label: transportDocLabel(t.mode),
      value: t.transportDocDate ? `${t.transportDocNumber} dated ${formatDate(t.transportDocDate)}` : t.transportDocNumber,
    });
  }
  if (t?.distanceKm && shows(display.showDistance)) meta.push({ label: "Distance", value: `${t.distanceKm} km` });
  for (const f of doc.customFields) {
    if (f.print && f.value) meta.push({ label: f.label, value: printedValue(f) });
  }

  // --- Columns -------------------------------------------------------------
  const showImages = display.showProductImages && doc.lines.some((l) => l.imageUrl);
  const discountColumn = fixed.forceDiscount || (!display.hideDiscount && display.discountColumn);
  const discountInline = !fixed.forceDiscount && !display.hideDiscount && !display.discountColumn;
  const columns: ColumnModel[] = [{ id: "index", label: "#", align: "left" }];
  if (showImages) columns.push({ id: "image", label: "", align: "center" });
  columns.push({ id: "item", label: labels.item, align: "left" });
  if (fixed.period) columns.push({ id: "period", label: "Period", align: "left" });
  if (!display.hideHsn) columns.push({ id: "hsn", label: labels.hsn, align: "left" });
  if (!display.hideQuantity) columns.push({ id: "qty", label: labels.qty, align: "right" });
  columns.push({ id: "rate", label: labels.rate, align: "right" });
  if (discountColumn) columns.push({ id: "discount", label: labels.discount, align: "right" });
  if (showTax) {
    columns.push({ id: "taxable", label: labels.taxable, align: "right" });
    columns.push({ id: "tax", label: labels.tax, align: "right" });
  }
  columns.push({ id: "amount", label: labels.amount, align: "right" });

  // --- Lines ---------------------------------------------------------------
  const priceFormat = decimals(display.priceDecimals, currency);
  let lastSection: string | null = null;
  const lines: LineRowModel[] = doc.lines.map((l, i) => {
    const section = template.options.layout.sectionTitles && l.section && l.section !== lastSection ? l.section : null;
    lastSection = l.section ?? lastSection;
    const share = extraShare(l, interstate);
    const taxPaise = toPaise(l.cgst) + toPaise(l.sgst) + toPaise(l.igst) + toPaise(l.cess);
    const discount = toPaise(l.discountAmount);
    const rateNotes = [
      l.priceIncludesTax && showTax ? "incl. tax" : "",
      discountInline && discount > 0 ? `less ${paise(discount, currency)}` : "",
    ].filter(Boolean);
    return {
      id: l.id,
      section,
      index: i + 1,
      name: l.name,
      description: display.showProductDescription ? l.description : null,
      fields: l.customFields.filter((f) => f.print && f.value).map((f) => ({ label: f.label, value: printedValue(f) })),
      imageUrl: showImages ? l.imageUrl ?? null : null,
      period: l.period ?? "",
      hsn: l.hsn ?? "",
      qty: `${quantityText(l.quantity, display.quantityThreeDecimals)}${l.unit ? ` ${l.unit}` : ""}`,
      rate: priceFormat.format(Number(l.unitPrice)),
      rateNote: rateNotes.length ? rateNotes.join(" · ") : null,
      discount: discount > 0 ? paise(discount, currency) : "—",
      taxable: amount(l.taxableValue, currency),
      taxableNote: share > 0 ? `after −${paise(share, currency)} extra disc.` : null,
      tax: paise(taxPaise, currency),
      taxNote: toPaise(l.cess) > 0 ? `${l.taxRate}% + ${l.cessRate}% cess` : `${l.taxRate}%`,
      total: amount(l.total, currency),
    };
  });
  const totalQty = doc.lines.reduce((acc, l) => acc + Math.round(Number(l.quantity) * 1000), 0) / 1000;

  // --- HSN summary ---------------------------------------------------------
  const byRate = new Map<string, { taxable: number; cgst: number; sgst: number; igst: number; cess: number }>();
  const add = (key: string, r: { taxable: string; cgst: string; sgst: string; igst: string; cess?: string }) => {
    const row = byRate.get(key) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
    row.taxable += toPaise(r.taxable);
    row.cgst += toPaise(r.cgst);
    row.sgst += toPaise(r.sgst);
    row.igst += toPaise(r.igst);
    row.cess += toPaise(r.cess ?? "0");
    byRate.set(key, row);
  };
  for (const l of doc.lines) add(`${l.hsn ?? "—"}|${l.taxRate}`, { ...l, taxable: l.taxableValue });
  for (const c of doc.charges ?? []) {
    // After its share of the extra discount; older documents have only the amount.
    add(`Charges|${Number(c.taxRate)}`, { ...c, taxable: c.taxableValue ?? c.amount });
  }
  const hsnRows: HsnRowModel[] =
    // A tax invoice or note always shows its HSN/SAC: in the column, or here when the column is hidden.
    showTax && (display.showHsnSummary || (display.hideHsn && doc.docType !== "quotation"))
      ? [...byRate.entries()].map(([key, r]) => {
          const [hsn, rate] = key.split("|");
          return {
            key,
            hsn,
            rate,
            taxable: paise(r.taxable, currency),
            cgst: paise(r.cgst, currency),
            sgst: paise(r.sgst, currency),
            igst: paise(r.igst, currency),
            cess: paise(r.cess, currency),
          };
        })
      : [];

  // --- Totals --------------------------------------------------------------
  const totals: SumRowModel[] = [{ label: "Subtotal", value: amount(doc.subtotal, currency) }];
  if (toPaise(doc.discountTotal) > 0) totals.push({ label: "Discount", value: amount(doc.discountTotal, currency), negative: true });
  for (const c of doc.charges ?? []) {
    totals.push({ label: showTax ? `${c.name} (${Number(c.taxRate)}% GST)` : c.name, value: amount(c.amount, currency) });
  }
  if (toPaise(doc.extraDiscount) > 0) {
    totals.push({ label: "Extra discount", value: amount(doc.extraDiscount, currency), negative: true });
  }
  if (showTax || doc.supplyType === "export_lut") totals.push({ label: "Taxable amount", value: amount(doc.taxableTotal, currency) });
  if (showTax) {
    if (interstate) totals.push({ label: "IGST", value: amount(doc.igstTotal, currency) });
    else {
      totals.push({ label: "CGST", value: amount(doc.cgstTotal, currency) });
      totals.push({ label: "SGST", value: amount(doc.sgstTotal, currency) });
    }
    if (hasCess) totals.push({ label: "Cess", value: amount(doc.cessTotal, currency) });
  }
  if (doc.supplyType === "reverse_charge") {
    totals.push({ label: REVERSE_CHARGE_LINE, value: amount(doc.taxTotal, currency) });
  }
  for (const e of doc.expenses ?? []) {
    if (toPaise(e.amount) > 0) {
      totals.push({ label: `${e.name} (non-GST)`, value: amount(e.amount, currency) });
    }
  }
  if (display.showRoundOff && toPaise(doc.roundOff) !== 0) {
    totals.push({ label: "Round off", value: amount(doc.roundOff, currency) });
  }
  totals.push({ label: challan ? "Total value" : "Total", value: formatCurrency(doc.total, currency), emphasis: "total" });
  if (foreign) {
    totals.push({
      label: "INR equivalent",
      value: formatCurrency(convertAmountToInr(doc.total, exchangeRate), DEFAULT_CURRENCY),
    });
  }

  const payments: string[] = [];
  const issuedInvoice = isInvoice && doc.status === "active";
  const net = toPaise(doc.netAdjustment);
  if (issuedInvoice && net !== 0) {
    totals.push({ label: "Credit and debit notes", value: paise(Math.abs(net), currency), negative: net < 0 });
  }
  if (isInvoice && display.showPayments && toPaise(doc.amountPaid) > 0) {
    totals.push({ label: "Amount paid", value: amount(doc.amountPaid, currency) });
    for (const p of doc.payments) {
      payments.push(`${formatCurrency(p.amount, currency)} paid via ${paymentModeLabel(p.mode)} on ${formatDate(p.paidOn)}`);
    }
  }
  if (issuedInvoice && display.showAmountDue && (toPaise(doc.amountPaid) > 0 || net !== 0)) {
    totals.push({ label: "Total amount due", value: amount(due, currency), emphasis: "due" });
  }

  // --- Bank ----------------------------------------------------------------
  const bankDetails = seller.bank;
  const bankRows: MetaRow[] = bankDetails
    ? ([
        ["Bank", bankDetails.bankName],
        ["Account holder name", bankDetails.accountName],
        ["Account #", bankDetails.accountNumber],
        ["IFSC", bankDetails.ifsc],
        ["Branch", bankDetails.branch],
        ["UPI", bankDetails.upiId],
      ] as const)
        .filter(([, v]) => !!v)
        .map(([label, value]) => ({ label, value }))
    : [];
  const upi =
    !foreign && isInvoice && bankDetails?.upiId && doc.status === "active" && Number(due) > 0
      ? upiLink(bankDetails.upiId, seller.name || "Payee", due, doc.number)
      : null;
  const bank =
    isInvoice && bankDetails && (bankDetails.accountNumber || bankDetails.upiId) ? { rows: bankRows, upi } : null;

  const notice = purpose
    ? doc.returnable
      ? `Returnable goods${doc.dueDate ? `, to be returned by ${formatDate(doc.dueDate)}` : ""}. Not for sale.`
      : null
    : doc.supplyType === "bill_of_supply" && !seller.gstin
      ? "The supplier is not registered under GST."
      : doc.supplyType === "reverse_charge"
        ? "Tax on this supply is payable by the recipient under reverse charge."
        : null;

  return {
    baseId: template.baseId,
    options: template.options,
    accent: branding.accentColor,
    title: documentTitle(doc),
    declaration: purpose ? purpose.declaration : exportDeclaration(doc.supplyType),
    copyLabel: copy && printsCopies(doc) ? copyLabelFor(doc.docType, copy) : null,
    number: draft ? "Draft — not yet numbered" : doc.number,
    status: draft ? "draft" : doc.status === "cancelled" ? "cancelled" : "issued",
    seller: {
      // A tax invoice or note must name its supplier and GSTIN (Rule 46(a)), whatever the header shows.
      show: display.showCompanyDetails || (doc.docType !== "quotation" && !!seller.gstin),
      name: seller.name || "Your company",
      brand: display.showBrandName ? seller.tradeName ?? null : null,
      logoUrl: seller.logoUrl ?? null,
      lines: [seller.address ?? "", [seller.phone, seller.email].filter(Boolean).join(" · ")].filter(Boolean),
      gstin: seller.gstin ?? null,
      pan: seller.pan ?? null,
    },
    parties: [billTo, shipTo, dispatchFrom].filter((p): p is PartyModel => !!p),
    billTo,
    shipTo,
    dispatchFrom,
    meta,
    notice,
    columns,
    lines,
    totalItems: `${doc.lines.length} / ${String(totalQty)}`,
    showTax,
    interstate,
    hasCess,
    hsnRows,
    totals,
    payments,
    amountInWords: amountInWords(doc.total, currency),
    bank,
    notes: doc.notes,
    terms: doc.terms,
    signatureUrl: doc.signatureUrl,
    signatory: `For ${seller.name || "the company"}`,
    // A challan comes back signed by whoever took the goods.
    receiverSignature: display.showReceiverSignature || challan,
    receiverNote: challan ? "Received the above goods in good condition" : null,
    footerText: branding.footerText,
    watermark: branding.watermark,
  };
}