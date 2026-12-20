import type { GstTreatment } from "@/lib/billing/types";
/**
 * Purchases: bills received from suppliers, and their credit and debit notes.
 * Client-safe. Amounts are decimal strings in rupees, as stored.
 */

export const PURCHASE_KINDS = ["bill", "credit_note", "debit_note"] as const;
export type PurchaseKind = (typeof PURCHASE_KINDS)[number];

export const PURCHASE_KIND_LABEL: Record<PurchaseKind, string> = {
  bill: "Purchase bill",
  credit_note: "Credit note from supplier",
  debit_note: "Debit note from supplier",
};

export const PURCHASE_SUPPLY_TYPES = ["regular", "import_goods", "import_services", "sez", "isd"] as const;
export type PurchaseSupplyType = (typeof PURCHASE_SUPPLY_TYPES)[number];

export const PURCHASE_SUPPLY_LABEL: Record<PurchaseSupplyType, string> = {
  regular: "From a supplier in India",
  import_goods: "Import of goods (bill of entry)",
  import_services: "Import of services",
  sez: "From an SEZ unit",
  isd: "Credit from our Input Service Distributor (ISD)",
};

/**
 * Whether the bill's tax is taken as input tax credit: "eligible"; blocked
 * under section 17(5) (food, motor vehicles, personal use and the like):
 * "blocked", reported and reversed in GSTR-3B; or simply not claimed.
 */
export const ITC_CHOICES = ["eligible", "blocked", "not_claimed"] as const;
export type ItcChoice = (typeof ITC_CHOICES)[number];

export const ITC_LABEL: Record<ItcChoice, string> = {
  eligible: "Claim ITC",
  blocked: "Blocked under section 17(5)",
  not_claimed: "Not claiming ITC",
};

export type PurchaseStatus = "draft" | "active" | "cancelled";

/** The supplier as on the bill. */
export interface VendorSnapshot {
  name: string;
  gstin: string | null;
  /** Two-digit GST State code; "97" (other territory) or "96" (foreign) for imports. */
  stateCode: string | null;
  address: string | null;
  phone: string | null;
}

export interface PurchaseLine {
  /** Nil-rated, exempt or non-GST, for GSTR-3B table 5; null: from the rate. */
  gstTreatment?: GstTreatment | null;
  name: string;
  hsn: string | null;
  unit: string | null;
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  discountAmount: string;
  taxableValue: string;
  taxRate: string;
  cessRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  total: string;
}

export interface PurchasePayment {
  id: string;
  amount: string;
  paidOn: string;
  mode: string;
  reference: string | null;
  notes: string | null;
}

export interface PurchaseBillSummary {
  id: string;
  kind: PurchaseKind;
  status: PurchaseStatus;
  vendorId: string | null;
  vendor: VendorSnapshot;
  billNumber: string;
  billDate: string;
  dueDate: string | null;
  gstin: string | null;
  reverseCharge: boolean;
  supplyType: PurchaseSupplyType;
  itc: ItcChoice;
  itcPeriod: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  total: string;
  amountPaid: string;
}

export interface PurchaseBill extends PurchaseBillSummary {
  fy: string;
  placeOfSupply: string;
  isInterstate: boolean;
  adjustsBillId: string | null;
  roundOff: string;
  notes: string | null;
  lines: PurchaseLine[];
  payments: PurchasePayment[];
}

/** "102026" for a bill dated 2026-10-xx: the month its credit is claimed in by default. */
export function fpOf(isoDate: string): string {
  return `${isoDate.slice(5, 7)}${isoDate.slice(0, 4)}`;
}

/** What is still to be paid to the supplier. A note has no balance. */
export function purchaseBalance(b: Pick<PurchaseBillSummary, "kind" | "status" | "total" | "amountPaid">): number {
  if (b.kind !== "bill" || b.status !== "active") return 0;
  return Math.max(0, Math.round((Number(b.total) - Number(b.amountPaid)) * 100) / 100);
}
