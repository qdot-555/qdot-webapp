import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments } from "@/db/schema/billing";
import { loadDocument } from "../read";
import type { BillingContext } from "../server";
import type { BillingDocument } from "../types";
import type { AdjustedInvoice, ExportDocument } from "./common";

/**
 * Loads a BillingDocument and converts it to an ExportDocument with full
 * adjusted invoice context (if adjusting an invoice).
 */
export async function loadExportDocument(
  ctx: BillingContext,
  id: string
): Promise<ExportDocument | null> {
  const doc = await loadDocument(ctx, id);
  if (!doc) return null;

  let adjusts: AdjustedInvoice | null = null;
  if (doc.adjusts) {
    const [invRow] = await db
      .select({
        number: billingDocuments.number,
        issueDate: billingDocuments.issueDate,
        total: billingDocuments.total,
        currency: billingDocuments.currency,
        exchangeRate: billingDocuments.exchangeRate,
        supplyType: billingDocuments.supplyType,
        isInterstate: billingDocuments.isInterstate,
      })
      .from(billingDocuments)
      .where(eq(billingDocuments.id, doc.adjusts.id))
      .limit(1);

    if (invRow) {
      adjusts = {
        number: invRow.number,
        issueDate: invRow.issueDate,
        total: invRow.total,
        currency: invRow.currency,
        exchangeRate: String(invRow.exchangeRate ?? "1"),
        supplyType: (invRow.supplyType ?? "tax_invoice") as ExportDocument["supplyType"],
        isInterstate: invRow.isInterstate,
      };
    } else {
      adjusts = {
        number: doc.adjusts.number,
        issueDate: doc.adjusts.issueDate,
        total: "0",
        supplyType: "tax_invoice",
        isInterstate: doc.isInterstate,
      };
    }
  }

  return billingDocToExportDoc(doc, adjusts);
}

export function billingDocToExportDoc(
  doc: BillingDocument,
  adjusts: AdjustedInvoice | null = null
): ExportDocument {
  return {
    id: doc.id,
    docType: doc.docType,
    status: doc.status,
    number: doc.number,
    fy: doc.fy,
    sequence: 0,
    prefixId: doc.prefixId,
    challanType: doc.challanType ?? null,
    suffixId: doc.suffixId,
    issueDate: doc.issueDate,
    customer: doc.customer,
    seller: doc.seller,
    placeOfSupply: doc.placeOfSupply,
    isInterstate: doc.isInterstate,
    supplyType: doc.supplyType,
    currency: doc.currency ?? "INR",
    exchangeRate: doc.exchangeRate ?? "1",
    total: doc.total,
    roundOff: doc.roundOff,
    taxableTotal: doc.taxableTotal,
    cgstTotal: doc.cgstTotal,
    sgstTotal: doc.sgstTotal,
    igstTotal: doc.igstTotal,
    cessTotal: doc.cessTotal ?? "0",
    amountPaid: doc.amountPaid,
    notes: doc.notes,
    shipTo: doc.shipTo,
    transport: doc.transport,
    charges: doc.charges ?? [],
    expenses: doc.expenses ?? [],
    lines: (doc.lines ?? []).map((l) => ({
      name: l.name,
      description: l.description,
      hsn: l.hsn,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      priceIncludesTax: l.priceIncludesTax,
      discountAmount: l.discountAmount,
      taxRate: l.taxRate,
      cessRate: l.cessRate ?? "0",
      taxableValue: l.taxableValue,
      cgst: l.cgst,
      sgst: l.sgst,
      igst: l.igst,
      cess: l.cess ?? "0",
      total: l.total,
      gstTreatment: l.gstTreatment ?? null,
    })),
    adjusts,
  };
}
