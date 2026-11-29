/**
 * Delivery challans: goods moved under Rule 55 of the CGST Rules, in lieu of
 * an invoice at the time of removal.
 *
 * Rule 55(1) allows one for liquid gas whose quantity is not known at removal,
 * for job work, for reasons other than by way of supply, and for supplies the
 * Board notifies; Section 31(7) covers goods sent on approval, and Rule 55(5)
 * goods sent in lots against one invoice. The purpose decides what the challan
 * says about tax (Rule 55(1)(vii) asks for it only where the movement is a
 * supply), how it is counted in GSTR-1 Table 13, which e-way bill sub-type it
 * travels under, whether the goods are expected back, and whether it later
 * turns into an invoice. Client-safe, so the editor and the server agree.
 */

import { addDays, todayIst } from "./types";

export const CHALLAN_TYPES = [
  "supply_on_approval",
  "job_work",
  "job_work_return",
  "liquid_gas",
  "skd_ckd",
  "line_sales",
  "own_use",
  "exhibition",
  "others",
] as const;

export type ChallanType = (typeof CHALLAN_TYPES)[number];

/** GSTR-1 Table 13 "nature of document" codes for challans (doc_num 9–12). */
export type ChallanNature = 9 | 10 | 11 | 12;

export interface ChallanTypeInfo {
  label: string;
  /** One line on the printed challan saying why the goods move. */
  declaration: string;
  /** Help under the purpose picker in the editor. */
  hint: string;
  nature: ChallanNature;
  /** The e-way bill sub-supply type to pick on ewaybillgst.gov.in (document type: Delivery Challan). */
  ewayBillSubType: string;
  /** The movement is a supply to the consignee, so GST is shown on the challan (Rule 55(1)(vii)). */
  forSupply: boolean;
  /** The goods are expected back by default. */
  returnable: boolean;
  /** Days after the challan date the goods are due back, when there is a legal limit. */
  returnDays: number | null;
  /** A tax invoice can be raised from it once the goods are accepted or sold. */
  invoiceable: boolean;
  /** The goods can move to the business itself (another place, a fair, a van), with no customer. */
  allowsSelf: boolean;
}

export const CHALLAN_TYPE_INFO: Record<ChallanType, ChallanTypeInfo> = {
  supply_on_approval: {
    label: "Supply on approval",
    declaration: "Goods sent on approval (sale or return). A tax invoice will be issued on acceptance.",
    hint: "Invoice on acceptance, and within six months of removal at the latest (Section 31(7)). Goods not accepted come back.",
    nature: 10,
    ewayBillSubType: "Others",
    forSupply: true,
    returnable: true,
    returnDays: 180,
    invoiceable: true,
    allowsSelf: false,
  },
  job_work: {
    label: "Job work",
    declaration: "Goods sent for job work under Section 143 of the CGST Act. Not a supply.",
    hint: "Inputs must come back within one year and capital goods within three (Section 143). Report the challan in ITC-04.",
    nature: 9,
    ewayBillSubType: "Job Work",
    forSupply: false,
    returnable: true,
    returnDays: 365,
    invoiceable: false,
    allowsSelf: false,
  },
  job_work_return: {
    label: "Return after job work",
    declaration: "Goods returned to the principal after job work. Not a supply.",
    hint: "For a job worker sending processed goods back. Charges for the work are billed on a separate invoice.",
    nature: 12,
    ewayBillSubType: "Job Work Returns",
    forSupply: false,
    returnable: false,
    returnDays: null,
    invoiceable: false,
    allowsSelf: false,
  },
  liquid_gas: {
    label: "Liquid gas (quantity not known)",
    declaration: "Supply of liquid gas whose quantity was not known at removal. Quantity is provisional; a tax invoice will follow delivery.",
    hint: "Enter the quantity as estimated. Convert to an invoice once the delivered quantity is known (Rule 55(4)).",
    nature: 11,
    ewayBillSubType: "Others",
    forSupply: true,
    returnable: false,
    returnDays: null,
    invoiceable: true,
    allowsSelf: false,
  },
  skd_ckd: {
    label: "SKD/CKD or lots against an invoice",
    declaration: "Consignment sent in lots under Rule 55(5), against the invoice in the reference.",
    hint: "Issue the full invoice first and put its number in Reference. Each lot travels with a challan and a certified copy of the invoice; the original goes with the last lot.",
    nature: 12,
    ewayBillSubType: "SKD/CKD/Lots",
    forSupply: true,
    returnable: false,
    returnDays: null,
    invoiceable: false,
    allowsSelf: false,
  },
  line_sales: {
    label: "Line sales",
    declaration: "Goods taken out for line sales. Tax invoices are issued as they are sold.",
    hint: "The goods stay with you until sold; raise an invoice for each sale.",
    nature: 12,
    ewayBillSubType: "Line Sales",
    forSupply: false,
    returnable: false,
    returnDays: null,
    invoiceable: false,
    allowsSelf: true,
  },
  own_use: {
    label: "Own use or transfer within the same GSTIN",
    declaration: "Goods moved for own use, not as a supply.",
    hint: "To a warehouse or site under the same GSTIN. A transfer to a branch with another GSTIN is a supply and needs a tax invoice.",
    nature: 12,
    ewayBillSubType: "For Own Use",
    forSupply: false,
    returnable: false,
    returnDays: null,
    invoiceable: false,
    allowsSelf: true,
  },
  exhibition: {
    label: "Exhibition or fair",
    declaration: "Goods sent for an exhibition or fair. Not a supply.",
    hint: "Unsold goods usually come back; mark it returnable and set the date.",
    nature: 12,
    ewayBillSubType: "Exhibition or Fairs",
    forSupply: false,
    returnable: true,
    returnDays: null,
    invoiceable: false,
    allowsSelf: true,
  },
  others: {
    label: "Others (repair, testing, samples…)",
    declaration: "Goods moved for reasons other than by way of supply.",
    hint: "For example goods sent for repair, testing or as samples. Say what in Notes.",
    nature: 12,
    ewayBillSubType: "Others",
    forSupply: false,
    returnable: false,
    returnDays: null,
    invoiceable: true,
    allowsSelf: true,
  },
};

export function isChallanType(value: unknown): value is ChallanType {
  return typeof value === "string" && (CHALLAN_TYPES as readonly string[]).includes(value);
}

/** The info for a stored type, falling back to "others" for one the code no longer knows. */
export function challanInfo(type: string | null | undefined): ChallanTypeInfo {
  return CHALLAN_TYPE_INFO[isChallanType(type) ? type : "others"];
}

/** The return-by date a new challan of this type suggests, or "" when there is no limit. */
export function defaultReturnBy(type: ChallanType, issueDate: string): string {
  const days = CHALLAN_TYPE_INFO[type].returnDays;
  return days ? addDays(issueDate, days) : "";
}

/**
 * Draft → open (issued, goods on the way) → delivered, then either back
 * (returned) or invoiced (converted). Cancelled keeps the number used.
 */
export type ChallanStatus = "draft" | "open" | "delivered" | "returned" | "converted" | "cancelled";

export const CHALLAN_STATUS_LABEL: Record<ChallanStatus, string> = {
  draft: "Draft",
  open: "Open",
  delivered: "Delivered",
  returned: "Returned",
  converted: "Invoiced",
  cancelled: "Cancelled",
};

/** Issued and not yet closed by a return, an invoice or a cancellation. */
export const CHALLAN_LIVE_STATUSES = ["open", "delivered"] as const;

/** What happened to the goods after the challan was issued. */
export interface ChallanDelivery {
  deliveredOn: string | null;
  receivedBy: string | null;
  returnedOn: string | null;
  returnNote: string | null;
}

export const EMPTY_DELIVERY: ChallanDelivery = { deliveredOn: null, receivedBy: null, returnedOn: null, returnNote: null };

export function readDelivery(value: unknown): ChallanDelivery {
  const v = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const text = (k: string) => (typeof v[k] === "string" && v[k] ? (v[k] as string) : null);
  return { deliveredOn: text("deliveredOn"), receivedBy: text("receivedBy"), returnedOn: text("returnedOn"), returnNote: text("returnNote") };
}

/** The status a challan goes back to when the invoice made from it is cancelled, or a return is undone. */
export function challanStatusWithout(delivery: ChallanDelivery): "open" | "delivered" {
  return delivery.deliveredOn ? "delivered" : "open";
}

/** Goods expected back, still out, and past their return-by date. */
export function isReturnOverdue(
  doc: { status: string; returnable?: boolean | null; dueDate: string | null },
  today: string = todayIst()
): boolean {
  return (
    !!doc.returnable &&
    (CHALLAN_LIVE_STATUSES as readonly string[]).includes(doc.status) &&
    !!doc.dueDate &&
    doc.dueDate < today
  );
}

/** The consignee of goods that stay with the business: itself, at the ship-to address. */
export function selfConsignee(seller: { name: string; gstin?: string | null; stateCode?: string | null }) {
  return {
    name: seller.name ? `${seller.name} (self)` : "Self",
    contactName: null,
    gstin: seller.gstin ?? null,
    address: null,
    phone: null,
    email: null,
    stateCode: seller.stateCode ?? null,
  };
}

/** The copies a challan is prepared in (Rule 55(2)), all printed by default. */
export const CHALLAN_COPY_LABELS = {
  original: "ORIGINAL FOR CONSIGNEE",
  transport: "DUPLICATE FOR TRANSPORTER",
  supplier: "TRIPLICATE FOR CONSIGNER",
} as const;

/** Mode of transport, as the e-way bill asks for it. */
export const TRANSPORT_MODES = [
  { value: "road", label: "Road" },
  { value: "rail", label: "Rail" },
  { value: "air", label: "Air" },
  { value: "ship", label: "Ship" },
] as const;

export type TransportMode = (typeof TRANSPORT_MODES)[number]["value"];

export function transportModeLabel(mode: string | null | undefined): string | null {
  return TRANSPORT_MODES.find((m) => m.value === mode)?.label ?? null;
}

/** "LR", "RR", "AWB" or "BL": what the transport document is called for each mode. */
export function transportDocLabel(mode: string | null | undefined): string {
  if (mode === "rail") return "RR number";
  if (mode === "air") return "Airway bill number";
  if (mode === "ship") return "Bill of lading number";
  if (mode === "road") return "LR number";
  return "LR / RR / AWB number";
}
