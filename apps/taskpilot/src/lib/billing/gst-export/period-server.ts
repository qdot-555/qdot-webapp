/**
 * Every issued invoice and note of a return period, read in three queries, as
 * the GSTR-1 builder takes them. Server only.
 */

import { and, asc, between, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocumentLines, billingDocuments } from "@/db/schema/billing";
import type { SupplyType } from "../supply";
import type {
  BillingCharge,
  BillingDocType,
  GstTreatment,
  PartySnapshot,
  SellerSnapshot,
  ShipToDetails,
  TransportDetails,
} from "../types";
import type { AdjustedInvoice, ExportDocument } from "./common";

// Delivery challans count only in GSTR-1 Table 13 (Documents issued); the register keeps
// them out of every supply table.
const REPORTED_TYPES: BillingDocType[] = ["invoice", "credit_note", "debit_note", "delivery_challan"];

interface PeriodScope {
  workspaceId: string;
}

/**
 * The invoices, credit and debit notes and delivery challans dated `from`–`to` (inclusive),
 * cancelled ones too: GSTR-1 counts them under Documents issued. Drafts have no
 * number and are left out.
 */
export async function loadPeriodDocuments(scope: PeriodScope, from: string, to: string): Promise<ExportDocument[]> {
  const rows = await db
    .select()
    .from(billingDocuments)
    .where(
      and(
        eq(billingDocuments.workspaceId, scope.workspaceId),
        inArray(billingDocuments.docType, REPORTED_TYPES),
        ne(billingDocuments.status, "draft"),
        between(billingDocuments.issueDate, from, to)
      )
    )
    .orderBy(asc(billingDocuments.issueDate), asc(billingDocuments.sequence));
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const adjustedIds = [...new Set(rows.map((r) => r.adjustsDocumentId).filter((v): v is string => !!v))];
  const [lines, adjusted] = await Promise.all([
    db
      .select()
      .from(billingDocumentLines)
      .where(inArray(billingDocumentLines.documentId, ids))
      .orderBy(asc(billingDocumentLines.documentId), asc(billingDocumentLines.position)),
    adjustedIds.length > 0
      ? db
          .select({
            id: billingDocuments.id,
            number: billingDocuments.number,
            issueDate: billingDocuments.issueDate,
            total: billingDocuments.total,
            supplyType: billingDocuments.supplyType,
            isInterstate: billingDocuments.isInterstate,
            currency: billingDocuments.currency,
            exchangeRate: billingDocuments.exchangeRate,
          })
          .from(billingDocuments)
          .where(and(eq(billingDocuments.workspaceId, scope.workspaceId), inArray(billingDocuments.id, adjustedIds)))
      : Promise.resolve([]),
  ]);

  const linesByDoc = new Map<string, typeof lines>();
  for (const l of lines) linesByDoc.set(l.documentId, [...(linesByDoc.get(l.documentId) ?? []), l]);
  const adjustedById = new Map(adjusted.map((a) => [a.id, a]));

  return rows.map((row): ExportDocument => {
    const inv = row.adjustsDocumentId ? adjustedById.get(row.adjustsDocumentId) : undefined;
    const adjusts: AdjustedInvoice | null = inv
      ? {
          number: inv.number,
          issueDate: inv.issueDate,
          total: inv.total,
          supplyType: (inv.supplyType ?? "tax_invoice") as SupplyType,
          isInterstate: inv.isInterstate,
          currency: inv.currency ?? "INR",
          exchangeRate: String(inv.exchangeRate ?? "1"),
        }
      : null;
    return {
      id: row.id,
      docType: row.docType as BillingDocType,
      status: row.status,
      number: row.number,
      fy: row.fy,
      sequence: row.sequence,
      prefixId: row.prefixId ?? null,
      suffixId: row.suffixId ?? null,
      issueDate: row.issueDate,
      customer: row.customer as PartySnapshot,
      seller: row.seller as SellerSnapshot,
      placeOfSupply: row.placeOfSupply,
      isInterstate: row.isInterstate,
      supplyType: (row.supplyType ?? "tax_invoice") as SupplyType,
      // Foreign-currency documents are converted to INR for the return.
      currency: row.currency ?? "INR",
      exchangeRate: String(row.exchangeRate ?? "1"),
      challanType: row.challanType ?? null,
      total: row.total,
      roundOff: row.roundOff,
      taxableTotal: row.taxableTotal,
      cgstTotal: row.cgstTotal,
      sgstTotal: row.sgstTotal,
      igstTotal: row.igstTotal,
      cessTotal: row.cessTotal ?? "0",
      amountPaid: row.amountPaid,
      notes: row.notes,
      shipTo: (row.shipTo as ShipToDetails | null) ?? null,
      transport: (row.transport as TransportDetails | null) ?? null,
      charges: Array.isArray(row.charges) ? (row.charges as BillingCharge[]) : [],
      lines: (linesByDoc.get(row.id) ?? []).map((l) => ({
        name: l.name,
        description: l.description,
        hsn: l.hsn,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        priceIncludesTax: l.priceIncludesTax,
        discountAmount: l.discountAmount,
        taxRate: String(Number(l.taxRate)),
        cessRate: String(Number(l.cessRate ?? 0)),
        taxableValue: l.taxableValue,
        cgst: l.cgst,
        sgst: l.sgst,
        igst: l.igst,
        cess: l.cess ?? "0",
        total: l.total,
        gstTreatment: (l.gstTreatment as GstTreatment | null) ?? null,
      })),
      // A note whose invoice cannot be found is reported by its own facts, with a warning.
      adjusts,
    };
  });
}
