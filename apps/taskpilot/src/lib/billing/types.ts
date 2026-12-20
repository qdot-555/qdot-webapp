/**
 * Shapes shared by the billing API and screens. Client-safe: no database or
 * Node imports, so the editor and the lists can use the same definitions.
 */

import { toPaise } from "./calc";
import type { ChallanDelivery, ChallanType, TransportMode } from "./challan";
import type { CustomFieldValue } from "./custom-fields";
import type { SupplyType } from "./supply";
import type { ResolvedTemplate } from "./templates";

export type BillingDocType = "invoice" | "quotation" | "credit_note" | "debit_note" | "delivery_challan";

export const DOC_TYPE_LABEL: Record<BillingDocType, string> = {
  invoice: "Invoice",
  quotation: "Quotation",
  credit_note: "Credit note",
  debit_note: "Debit note",
  delivery_challan: "Delivery challan",
};

/** Credit and debit notes: raised against one issued invoice. */
export function isNote(docType: BillingDocType): docType is "credit_note" | "debit_note" {
  return docType === "credit_note" || docType === "debit_note";
}

/** Goods moved under Rule 55 in lieu of an invoice. */
export function isChallan(docType: string): docType is "delivery_challan" {
  return docType === "delivery_challan";
}

/** Where each type lives in the app. */
export const DOC_TYPE_BASE: Record<BillingDocType, string> = {
  invoice: "/billing/invoices",
  quotation: "/billing/quotations",
  credit_note: "/billing/credit-notes",
  debit_note: "/billing/debit-notes",
  delivery_challan: "/billing/delivery-challans",
};

/** The status an issued document starts in: quotations and challans are "open" until something closes them. */
export function issuedStatus(docType: BillingDocType): "open" | "active" {
  return docType === "quotation" || docType === "delivery_challan" ? "open" : "active";
}

/** A draft has no number yet; it gets one when it is issued. */
export type InvoiceStatus = "draft" | "active" | "cancelled";
export type QuotationStatus = "draft" | "open" | "converted" | "declined" | "cancelled";

/** What an invoice list shows, worked out from the stored status and amounts. */
export type PaymentStatus = "draft" | "paid" | "partial" | "unpaid" | "overdue" | "cancelled";

/** The number a draft carries until it is issued. */
export const DRAFT_NUMBER_PREFIX = "DRAFT-";

export function isDraft(doc: Pick<BillingDocumentSummary, "status">) {
  return doc.status === "draft";
}

export const PAYMENT_MODES = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "net_banking", label: "Net Banking" },
  { value: "cheque", label: "Cheque" },
  { value: "emi", label: "EMI" },
  { value: "tds", label: "TDS" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number]["value"];

export function paymentModeLabel(mode: string): string {
  return PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode;
}

/** The customer as it was when the document was saved. */
export interface PartySnapshot {
  name: string;
  contactName?: string | null;
  gstin?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  stateCode?: string | null;
}

/** Where goods go when that is not the billing address. */
export interface ShipToDetails {
  name: string;
  address: string | null;
  phone: string | null;
  stateCode?: string | null;
}

/** The seller as it was when the document was saved. */
export interface SellerSnapshot {
  name: string;
  gstin?: string | null;
  pan?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  stateCode?: string | null;
  /** The brand the company trades under, printed under its name when asked. */
  tradeName?: string | null;
  /** Where goods are sent from, when it is not the company address. */
  dispatchAddress?: string | null;
  bank?: BankDetails | null;
  /**
   * The signature from billing settings when the document was saved. Missing
   * on documents saved before it was kept here; those print today's.
   */
  signatureUrl?: string | null;
}

export interface BankDetails {
  accountName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  branch: string;
  upiId: string;
}

/**
 * What a line is for GST returns: taxed, or one of the three kinds of supply
 * GSTR-1 table 8 and GSTR-3B 3.1(c)/(e) count apart. Nil-rated: GST at 0%
 * (fresh vegetables). Exempt: exempted by notification (healthcare,
 * education). Non-GST: outside GST altogether (petrol, alcohol for drinking).
 */
export const GST_TREATMENTS = ["taxable", "nil", "exempt", "non_gst"] as const;
export type GstTreatment = (typeof GST_TREATMENTS)[number];
export const GST_TREATMENT_LABEL: Record<GstTreatment, string> = {
  taxable: "Taxable",
  nil: "Nil-rated",
  exempt: "Exempt",
  non_gst: "Non-GST",
};
/** Treatments that carry no GST: the line is taxed at 0%. */
export const untaxedTreatment = (t: GstTreatment | null | undefined) => t === "nil" || t === "exempt" || t === "non_gst";

export interface BillingLine {
  id: string;
  position: number;
  itemId: string | null;
  name: string;
  description: string | null;
  hsn: string | null;
  unit: string | null;
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  taxRate: string;
  cessRate: string;
  discountAmount: string;
  taxableValue: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  total: string;
  /** Null on lines saved before it existed, or never chosen: see GstTreatment. */
  gstTreatment?: GstTreatment | null;
  /** A heading the line is grouped under on the print. */
  section: string | null;
  /** The period a service covers, like "Apr 2026". */
  period: string | null;
  customFields: CustomFieldValue[];
  /** The catalogue item's first image, for templates that show one. Not kept on the document. */
  imageUrl?: string | null;
}

/** A charge on top of the items — shipping, packing — taxed at its own rate. */
export interface BillingCharge {
  name: string;
  /** As typed: before tax and before its share of the extra discount. */
  amount: string;
  /**
   * After its share of the extra discount, what the tax is on. Missing on
   * documents saved before the discount came off before tax: there it is `amount`.
   */
  taxableValue?: string;
  taxRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

/** A non-GST expense or fee paid on behalf of the customer (CGST Rule 33 disbursement). */
export interface BillingExpense {
  name: string;
  amount: string;
}

/** How the goods travel, printed on the invoice for the e-way bill. */
export interface TransportDetails {
  ewayBillNumber: string | null;
  ewayBillDate: string | null;
  vehicleNumber: string | null;
  transporterName: string | null;
  transporterId: string | null;
  distanceKm: string | null;
  /** Road, rail, air or ship. Missing on documents saved before it was asked. */
  mode?: TransportMode | null;
  /** The transporter's LR, RR, airway bill or bill of lading number, and its date. */
  transportDocNumber?: string | null;
  transportDocDate?: string | null;
}

/** Goods moved above this value need an e-way bill. */
export const EWAY_BILL_THRESHOLD = 50000;

export interface BillingPayment {
  id: string;
  documentId: string;
  amount: string;
  paidOn: string;
  mode: string;
  reference: string | null;
  notes: string | null;
  createdAt: string;
}

/** One row of a list — everything but the lines. */
export interface BillingDocumentSummary {
  id: string;
  docType: BillingDocType;
  status: string;
  number: string;
  fy: string;
  issueDate: string;
  dueDate: string | null;
  customerId: string | null;
  customer: PartySnapshot;
  currency: string;
  exchangeRate: string;
  total: string;
  amountPaid: string;
  /** Debit notes less credit notes issued against an invoice: what it now comes to is total plus this. */
  netAdjustment: string;
  taxTotal: string;
  sourceDocumentId: string | null;
  createdAt: string;
  /** Mode of the latest payment, on list rows only. */
  lastPaymentMode?: string | null;
  /** On a delivery challan: why the goods move, and whether they are expected back. */
  challanType?: ChallanType | null;
  returnable?: boolean;
}

export interface BillingDocument extends BillingDocumentSummary {
  seller: SellerSnapshot;
  placeOfSupply: string | null;
  isInterstate: boolean;
  reference: string | null;
  notes: string | null;
  terms: string | null;
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  roundOff: string;
  extraDiscount: string;
  supplyType: SupplyType;
  /** The registration the document was supplied under; null is the primary one. */
  gstRegistrationId: string | null;
  /** On an export under LUT or bond: its reference. */
  lutReference: string | null;
  shipTo: ShipToDetails | null;
  customFields: CustomFieldValue[];
  /** The template it prints with: kept at issue, or today's selection for a draft. */
  template: ResolvedTemplate;
  /** The prefix and suffix entries it was numbered with, when known. */
  prefixId: string | null;
  suffixId: string | null;
  /** On a credit or debit note: the invoice it adjusts, and why. */
  adjusts: { id: string; number: string; issueDate: string } | null;
  noteReason: string | null;
  /** On an invoice: the notes issued or drafted against it. */
  adjustments: Array<{ id: string; docType: "credit_note" | "debit_note"; number: string; status: string; total: string }>;
  /** On a draft made from a shop order: that order and what it came to. */
  sourceOrder: { id: string; total: string } | null;
  charges: BillingCharge[];
  /** Non-GST expenses / fees paid on behalf of the customer, added after tax. */
  expenses: BillingExpense[];
  transport: TransportDetails | null;
  /** The signature printed above "Authorised signatory": the one kept on issue, or today's for a draft. */
  signatureUrl: string | null;
  lines: BillingLine[];
  payments: BillingPayment[];
  /** On a quotation or challan that became an invoice, that invoice. */
  convertedTo: { id: string; number: string } | null;
  /** On an invoice made from a quotation or a delivery challan, that document. */
  convertedFrom: { id: string; number: string; docType: BillingDocType; issueDate: string } | null;
  /** On a delivery challan: when it was delivered, to whom, and when it came back. */
  delivery: ChallanDelivery | null;
}

/**
 * Whether a document can still be opened in the editor: a draft; an issued
 * invoice or note; an open or declined quotation; an open or delivered
 * challan. An invoice with notes issued against it is settled by those notes
 * and is not edited again.
 */
export function canEditDocument(
  doc: Pick<BillingDocumentSummary, "docType" | "status"> & { adjustments?: Array<{ status: string }> }
): boolean {
  if (doc.status === "draft") return true;
  if (doc.docType === "quotation") return doc.status === "open" || doc.status === "declined";
  if (doc.docType === "delivery_challan") return doc.status === "open" || doc.status === "delivered";
  if (doc.docType === "invoice" && doc.adjustments?.some((a) => a.status === "active")) return false;
  return doc.status === "active";
}

/** Today in India as YYYY-MM-DD, which is what every document date is compared to. */
export function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  // A half-typed date in a form: no answer, rather than a RangeError.
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Payable = Pick<BillingDocumentSummary, "total" | "amountPaid"> & { netAdjustment?: string | null };

/** What an invoice now comes to: its total, moved by the notes issued against it. */
export function payablePaise(doc: Payable): number {
  return toPaise(doc.total) + toPaise(doc.netAdjustment ?? "0");
}

/** "INV-26-27-0001": a document number as a file name. */
export function documentFileName(number: string) {
  return number.replace(/[\/\\:*?"<>|]/g, "-");
}

export function balanceDue(doc: Payable): string {
  const due = payablePaise(doc) - toPaise(doc.amountPaid);
  return (Math.max(due, 0) / 100).toFixed(2);
}

export function paymentStatus(
  doc: Payable & Pick<BillingDocumentSummary, "status" | "dueDate">,
  today: string = todayIst()
): PaymentStatus {
  if (doc.status === "cancelled") return "cancelled";
  if (doc.status === "draft") return "draft";
  const total = payablePaise(doc);
  const paid = toPaise(doc.amountPaid);
  if (paid >= total) return "paid";
  if (doc.dueDate && doc.dueDate < today) return "overdue";
  return paid > 0 ? "partial" : "unpaid";
}

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  draft: "Draft",
  paid: "Paid",
  partial: "Partially paid",
  unpaid: "Unpaid",
  overdue: "Overdue",
  cancelled: "Cancelled",
};

export const QUOTATION_STATUS_LABEL: Record<QuotationStatus, string> = {
  draft: "Draft",
  open: "Open",
  converted: "Converted",
  declined: "Declined",
  cancelled: "Cancelled",
};
