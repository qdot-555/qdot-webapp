/**
 * Indian GST e-Invoicing: FORM GST INV-01 standards.
 *
 * Provides:
 * 1. FORM GST INV-01 JSON payload (the standard schema accepted by the Invoice
 *    Registration Portal (IRP) and GST Suvidha Providers (GSPs)).
 * 2. FORM GST INV-01 XML representation (the standardized GST XML invoice
 *    data exchange structure for ERPs, GST portals, and customs/accounting systems).
 */

import { toPaise } from "../calc";
import { isExport } from "../supply";
import {
  buyerGstin,
  cleanEmail,
  compact,
  einvoiceDate,
  ExportIssues,
  GstExportError,
  noteForeignConversion,
  phoneDigits,
  round,
  rupees,
  sellerState,
  splitAddress,
  taxRows,
  text,
  toInrPaise,
  validGstin,
  type ExportDocument,
  type ExportIssue,
  type TaxRow,
} from "./common";

export const EINVOICE_VERSION = "1.1";

/**
 * Determines the Supply Type Code according to GST INV-01:
 * - B2B: Business to business
 * - SEZWP: SEZ with payment
 * - SEZWOP: SEZ without payment
 * - EXPWP: Export with payment of tax
 * - EXPWOP: Export without payment of tax
 * - DEXP: Deemed Export
 * - B2C: Business to Consumer
 */
export function einvoiceSupplyType(doc: ExportDocument): string {
  if (doc.supplyType === "export_igst") return "EXPWP";
  if (doc.supplyType === "export_lut") return "EXPWOP";
  const gstin = buyerGstin(doc);
  return gstin ? "B2B" : "B2C";
}

/**
 * Determines document type code according to GST INV-01:
 * - INV: Tax Invoice
 * - CRN: Credit Note
 * - DBN: Debit Note
 */
export function einvoiceDocType(docType: ExportDocument["docType"]): "INV" | "CRN" | "DBN" {
  if (docType === "credit_note") return "CRN";
  if (docType === "debit_note") return "DBN";
  return "INV";
}

export interface EInvoicePayload {
  Version: string;
  TranDtls: {
    TaxSch: "GST";
    SupTyp: string;
    RegRev: "Y" | "N";
    EcmGstin?: string;
    IgstOnIntra: "Y" | "N";
  };
  DocDtls: {
    Typ: "INV" | "CRN" | "DBN";
    No: string;
    Dt: string;
  };
  SellerDtls: {
    Gstin: string;
    LglNm: string;
    TrdNm?: string;
    Addr1: string;
    Addr2?: string;
    Loc: string;
    Pin: number;
    Stcd: string;
    Ph?: string;
    Em?: string;
  };
  BuyerDtls: {
    Gstin: string;
    LglNm: string;
    TrdNm?: string;
    Pos: string;
    Addr1: string;
    Addr2?: string;
    Loc: string;
    Pin: number;
    Stcd: string;
    Ph?: string;
    Em?: string;
  };
  DispDtls?: {
    Nm: string;
    Addr1: string;
    Addr2?: string;
    Loc: string;
    Pin: number;
    Stcd: string;
  };
  ShipDtls?: {
    LglNm: string;
    TrdNm?: string;
    Gstin?: string;
    Addr1: string;
    Addr2?: string;
    Loc: string;
    Pin: number;
    Stcd: string;
  };
  ItemList: Array<{
    SlNo: string;
    PrdDesc: string;
    IsServc: "Y" | "N";
    HsnCd: string;
    Qty: number;
    Unit: string;
    UnitPrice: number;
    TotAmt: number;
    Discount: number;
    PreTaxVal: number;
    AssAmt: number;
    GstRt: number;
    IgstAmt: number;
    CgstAmt: number;
    SgstAmt: number;
    CesRt: number;
    CesAmt: number;
    CesNonAdvlAmt: number;
    StateCesRt: number;
    StateCesAmt: number;
    StateCesNonAdvlAmt: number;
    OthChrg: number;
    TotItemVal: number;
  }>;
  ValDtls: {
    AssVal: number;
    CgstVal: number;
    SgstVal: number;
    IgstVal: number;
    CesVal: number;
    StCesVal: number;
    Discount: number;
    OthChrg: number;
    RndOffAmt: number;
    TotInvVal: number;
  };
  PayDtls?: {
    Nm?: string;
    AccDet?: string;
    Mode?: string;
    FinIsrc?: string;
    PayTerm?: string;
    PayInstr?: string;
    PaidAmt?: number;
    PaymtDue?: number;
  };
  RefDtls?: {
    InvRm?: string;
    PrecDocDtls?: Array<{
      InvNo: string;
      InvDt: string;
    }>;
  };
  EwbDtls?: {
    TransId?: string;
    TransName?: string;
    TransMode?: string;
    Distance?: number;
    TransDocNo?: string;
    TransDocDt?: string;
    VehNo?: string;
    VehType?: string;
  };
}

/**
 * Builds the FORM GST INV-01 structured object for an invoice or credit/debit note.
 */
export function buildEInvoice(doc: ExportDocument): { data: EInvoicePayload; issues: ExportIssue[] } {
  const issues = new ExportIssues();
  const where = doc.number;

  if (doc.docType === "quotation") {
    issues.error("A quotation cannot be exported as an e-invoice.", where);
  }
  if (doc.docType === "delivery_challan") {
    issues.error("A delivery challan is not an invoice, so it is not e-invoiced.", where);
  }
  if (doc.supplyType === "bill_of_supply") {
    issues.error("Bills of Supply cannot be exported as e-invoices (tax invoices only).", where);
  }
  if (doc.status === "draft") {
    issues.error("Draft documents must be issued before generating e-invoices.", where);
  }
  if (doc.status === "cancelled") {
    issues.error("Cancelled documents cannot be exported as e-invoices.", where);
  }
  if (!doc.seller.gstin || !validGstin(doc.seller.gstin)) {
    issues.error("The seller must have a valid 15-character GSTIN for e-invoicing.", where);
  }

  const sState = sellerState(doc);
  if (!sState) {
    issues.error("Seller state code is required.", where);
  }

  const sAddr = splitAddress(doc.seller.address);
  const sPin = sAddr.pin || 999999;
  if (!sAddr.pin) {
    issues.warn("Seller address does not include a 6-digit PIN code. Using 999999.", where);
  }

  const cGstin = buyerGstin(doc);
  if (!cGstin && !isExport(doc.supplyType)) {
    issues.error(
      "e-Invoicing (FORM GST INV-01) does not apply to unregistered B2C customers. Download GSTR-1 JSON or Excel instead.",
      where
    );
  }

  const typ = einvoiceDocType(doc.docType);
  if (typ === "CRN" || typ === "DBN") {
    if (!doc.adjusts?.number || !doc.adjusts?.issueDate) {
      issues.error(
        `${typ === "CRN" ? "Credit" : "Debit"} note requires original invoice reference (number and date) for e-invoicing.`,
        where
      );
    }
  }

  const bState = isExport(doc.supplyType) ? "96" : (doc.placeOfSupply || doc.customer.stateCode || sState || "96");
  const bStateCode = isExport(doc.supplyType) ? "96" : (cGstin ? cGstin.slice(0, 2) : (bState === "96" ? "96" : (doc.customer.stateCode || bState)));
  const bAddr = splitAddress(doc.customer.address);
  const bPin = isExport(doc.supplyType) ? 999999 : (bAddr.pin || 999999);
  if (!bAddr.pin && !isExport(doc.supplyType)) {
    issues.warn("Buyer address does not include a 6-digit PIN code. Using 999999.", where);
  }

  if (issues.hasErrors) {
    throw new GstExportError(issues.errors());
  }

  const rows = taxRows(doc, issues);
  // Non-GST supplies (petrol, alcohol for drinking) are outside e-invoicing.
  const nonGst = rows.filter((r) => r.treatment === "non_gst");
  if (nonGst.length > 0) {
    issues.warn(
      `${nonGst.map((r) => `"${r.name}"`).join(", ")} ${nonGst.length === 1 ? "is a non-GST supply" : "are non-GST supplies"}, outside e-invoicing. Bill ${nonGst.length === 1 ? "it" : "them"} on a separate bill of supply, or the IRP may reject this invoice.`,
      where
    );
  }
  noteForeignConversion(doc, issues);
  const supTyp = einvoiceSupplyType(doc);

  const itemList: EInvoicePayload["ItemList"] = rows.map((r: TaxRow, index: number) => {
    const slNo = String(index + 1);
    const prdDesc = (r.name || "Item").slice(0, 100);
    const isServc = r.isService ? "Y" : "N";
    const hsnCd = r.hsn || (r.isService ? "999999" : "000000");
    const qty = r.isService && (r.uqc === "NA" || r.quantity === 0) ? 0 : r.quantity;
    const unit = r.uqc && r.uqc !== "NA" ? r.uqc : "OTH";
    const unitPrice = r.unitPrice;
    const totAmt = rupees(r.gross);
    const discount = rupees(r.discount);
    const assAmt = rupees(r.taxable);
    const gstRt = r.rate;
    const igstAmt = rupees(r.igst);
    const cgstAmt = rupees(r.cgst);
    const sgstAmt = rupees(r.sgst);
    const cesRt = r.cessRate;
    const cesAmt = rupees(r.cess);
    const totItemVal = round(assAmt + igstAmt + cgstAmt + sgstAmt + cesAmt, 2);

    return {
      SlNo: slNo,
      PrdDesc: prdDesc,
      IsServc: isServc,
      HsnCd: hsnCd,
      Qty: qty,
      Unit: unit,
      UnitPrice: unitPrice,
      TotAmt: totAmt,
      Discount: discount,
      PreTaxVal: totAmt - discount,
      AssAmt: assAmt,
      GstRt: gstRt,
      IgstAmt: igstAmt,
      CgstAmt: cgstAmt,
      SgstAmt: sgstAmt,
      CesRt: cesRt,
      CesAmt: cesAmt,
      CesNonAdvlAmt: 0,
      StateCesRt: 0,
      StateCesAmt: 0,
      StateCesNonAdvlAmt: 0,
      OthChrg: 0,
      TotItemVal: totItemVal,
    };
  });

  const assVal = round(itemList.reduce((sum, item) => sum + item.AssAmt, 0), 2);
  const cgstVal = round(itemList.reduce((sum, item) => sum + item.CgstAmt, 0), 2);
  const sgstVal = round(itemList.reduce((sum, item) => sum + item.SgstAmt, 0), 2);
  const igstVal = round(itemList.reduce((sum, item) => sum + item.IgstAmt, 0), 2);
  const cesVal = round(itemList.reduce((sum, item) => sum + item.CesAmt, 0), 2);
  const othChrg = rupees((doc.expenses ?? []).reduce((sum, e) => sum + toInrPaise(doc, e.amount), 0));
  const rndOffAmt = rupees(toInrPaise(doc, doc.roundOff));
  // IRP validation rule: TotInvVal = AssVal + CgstVal + SgstVal + IgstVal + CesVal + StCesVal + OthChrg - Discount + RndOffAmt
  const totInvVal = round(assVal + cgstVal + sgstVal + igstVal + cesVal + othChrg + rndOffAmt, 2);

  const valDtls: EInvoicePayload["ValDtls"] = {
    AssVal: assVal,
    CgstVal: cgstVal,
    SgstVal: sgstVal,
    IgstVal: igstVal,
    CesVal: cesVal,
    StCesVal: 0,
    Discount: 0,
    OthChrg: othChrg,
    RndOffAmt: rndOffAmt,
    TotInvVal: totInvVal,
  };

  const sellerDtls: EInvoicePayload["SellerDtls"] = compact({
    Gstin: doc.seller.gstin!,
    LglNm: text(doc.seller.name, 100) || "Seller",
    TrdNm: text(doc.seller.tradeName, 100),
    Addr1: text(sAddr.addr1, 100) || "Address line 1",
    Addr2: text(sAddr.addr2, 100),
    Loc: text(sAddr.loc, 50) || "City",
    Pin: sPin,
    Stcd: sState!,
    Ph: phoneDigits(doc.seller.phone),
    Em: cleanEmail(doc.seller.email),
  });

  const buyerDtls: EInvoicePayload["BuyerDtls"] = compact({
    Gstin: isExport(doc.supplyType) ? "URP" : (cGstin || "URP"),
    LglNm: text(doc.customer.name, 100) || "Buyer",
    TrdNm: text(doc.customer.contactName, 100),
    Pos: bState,
    Addr1: text(bAddr.addr1, 100) || "Address line 1",
    Addr2: text(bAddr.addr2, 100),
    Loc: text(bAddr.loc, 50) || "City",
    Pin: bPin,
    Stcd: bStateCode,
    Ph: phoneDigits(doc.customer.phone),
    Em: cleanEmail(doc.customer.email),
  });

  const tranDtls: EInvoicePayload["TranDtls"] = {
    TaxSch: "GST",
    SupTyp: supTyp,
    RegRev: doc.supplyType === "reverse_charge" ? "Y" : "N",
    IgstOnIntra: "N",
  };

  const docDtls: EInvoicePayload["DocDtls"] = {
    Typ: typ,
    No: doc.number.slice(0, 16),
    Dt: einvoiceDate(doc.issueDate),
  };

  let shipDtls: EInvoicePayload["ShipDtls"] | undefined;
  if (doc.shipTo) {
    const shipAddr = splitAddress(doc.shipTo.address);
    const shipState = doc.shipTo.stateCode || bState;
    shipDtls = compact({
      LglNm: text(doc.shipTo.name, 100) || "Consignee",
      Addr1: text(shipAddr.addr1, 100) || "Shipping Address",
      Addr2: text(shipAddr.addr2, 100),
      Loc: text(shipAddr.loc, 50) || "City",
      Pin: shipAddr.pin || 999999,
      Stcd: shipState,
    });
  }

  let payDtls: EInvoicePayload["PayDtls"] | undefined;
  if (doc.seller.bank) {
    const paidAmt = rupees(toInrPaise(doc, doc.amountPaid));
    const totalAmt = totInvVal;
    payDtls = compact({
      Nm: text(doc.seller.bank.accountName, 100),
      AccDet: text(doc.seller.bank.accountNumber, 30),
      FinIsrc: text(doc.seller.bank.ifsc, 11),
      PaidAmt: paidAmt,
      PaymtDue: round(Math.max(0, totalAmt - paidAmt), 2),
    });
  }

  let refDtls: EInvoicePayload["RefDtls"] | undefined;
  if (doc.adjusts) {
    refDtls = {
      PrecDocDtls: [
        {
          InvNo: doc.adjusts.number.slice(0, 16),
          InvDt: einvoiceDate(doc.adjusts.issueDate),
        },
      ],
    };
  }

  let ewbDtls: EInvoicePayload["EwbDtls"] | undefined;
  if (doc.transport) {
    ewbDtls = compact({
      TransId: text(doc.transport.transporterId, 15),
      TransName: text(doc.transport.transporterName, 100),
      VehNo: text(doc.transport.vehicleNumber, 20),
      Distance: doc.transport.distanceKm ? Number(doc.transport.distanceKm) : undefined,
    });
  }

  const payload: EInvoicePayload = compact({
    Version: EINVOICE_VERSION,
    TranDtls: tranDtls,
    DocDtls: docDtls,
    SellerDtls: sellerDtls,
    BuyerDtls: buyerDtls,
    ShipDtls: shipDtls,
    ItemList: itemList,
    ValDtls: valDtls,
    PayDtls: payDtls,
    RefDtls: refDtls,
    EwbDtls: ewbDtls,
  });

  return { data: payload, issues: issues.notes() };
}

/**
 * Returns JSON string conforming to FORM GST INV-01.
 */
export function buildEInvoiceJson(doc: ExportDocument): { json: string; issues: ExportIssue[] } {
  const { data, issues } = buildEInvoice(doc);
  return { json: JSON.stringify(data, null, 2), issues };
}

/**
 * Helper to escape XML special characters.
 */
function escapeXml(unsafe: string | number | boolean | null | undefined): string {
  if (unsafe === null || unsafe === undefined) return "";
  const s = String(unsafe);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generates an XML element string from key-value pairs or nested objects.
 */
function toXml(obj: unknown, tag: string, indent = "  "): string {
  if (obj === null || obj === undefined) return "";

  if (Array.isArray(obj)) {
    return obj.map((item) => toXml(item, tag, indent)).join("\n");
  }

  if (typeof obj === "object") {
    const inner = Object.entries(obj as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => {
        if (Array.isArray(v)) {
          return v.map((item) => toXml(item, k, indent + "  ")).join("\n");
        }
        if (typeof v === "object") {
          return toXml(v, k, indent + "  ");
        }
        return `${indent}  <${k}>${escapeXml(v as string | number)}</${k}>`;
      })
      .join("\n");
    return `${indent}<${tag}>\n${inner}\n${indent}</${tag}>`;
  }

  return `${indent}<${tag}>${escapeXml(obj as string | number)}</${tag}>`;
}

/**
 * Generates standard FORM GST INV-01 XML string.
 */
export function buildEInvoiceXml(doc: ExportDocument): { xml: string; issues: ExportIssue[] } {
  const { data, issues } = buildEInvoice(doc);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="http://www.gst.gov.in/schema/e-invoice" version="${EINVOICE_VERSION}">
${toXml(data.TranDtls, "TranDtls")}
${toXml(data.DocDtls, "DocDtls")}
${toXml(data.SellerDtls, "SellerDtls")}
${toXml(data.BuyerDtls, "BuyerDtls")}
${data.DispDtls ? toXml(data.DispDtls, "DispDtls") + "\n" : ""}${data.ShipDtls ? toXml(data.ShipDtls, "ShipDtls") + "\n" : ""}${toXml(data.ItemList, "ItemList")}
${toXml(data.ValDtls, "ValDtls")}
${data.PayDtls ? toXml(data.PayDtls, "PayDtls") + "\n" : ""}${data.RefDtls ? toXml(data.RefDtls, "RefDtls") + "\n" : ""}${data.EwbDtls ? toXml(data.EwbDtls, "EwbDtls") + "\n" : ""}</Invoice>`;

  return { xml, issues };
}
