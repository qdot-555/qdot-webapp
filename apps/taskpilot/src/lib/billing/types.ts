/**
 * Shapes shared by the billing API and screens. Client-safe: no database or
 * Node imports, so the editor and the lists can use the same definitions.
 */

import { toPaise } from "./calc";

export type BillingDocType = "invoice" | "quotation";

export const DOC_TYPE_LABEL: Record<BillingDocType, string> = {
  invoice: "Invoice",
  quotation: "Quotation",
};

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
  discountAmount: string;
  taxableValue: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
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

/** How the goods travel, printed on the invoice for the e-way bill. */
export interface TransportDetails {
  ewayBillNumber: string | null;
  ewayBillDate: string | null;
  vehicleNumber: string | null;
  transporterName: string | null;
  transporterId: string | null;
  distanceKm: string | null;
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
  total: string;
  amountPaid: string;
  taxTotal: string;
  sourceDocumentId: string | null;
  createdAt: string;
  /** Mode of the latest payment, on list rows only. */
  lastPaymentMode?: string | null;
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
  roundOff: string;
  extraDiscount: string;
  charges: BillingCharge[];
  transport: TransportDetails | null;
  /** The signature printed above "Authorised signatory": the one kept on issue, or today's for a draft. */
  signatureUrl: string | null;
  lines: BillingLine[];
  payments: BillingPayment[];
  /** On a quotation that became an invoice, that invoice. */
  convertedTo: { id: string; number: string } | null;
  /** On an invoice made from a quotation, that quotation. */
  convertedFrom: { id: string; number: string } | null;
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

export function balanceDue(doc: Pick<BillingDocumentSummary, "total" | "amountPaid">): string {
  const due = toPaise(doc.total) - toPaise(doc.amountPaid);
  return (Math.max(due, 0) / 100).toFixed(2);
}

export function paymentStatus(
  doc: Pick<BillingDocumentSummary, "status" | "total" | "amountPaid" | "dueDate">,
  today: string = todayIst()
): PaymentStatus {
  if (doc.status === "cancelled") return "cancelled";
  if (doc.status === "draft") return "draft";
  const total = toPaise(doc.total);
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
