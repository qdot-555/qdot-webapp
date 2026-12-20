/**
 * Reading billing documents back: rows into the shapes in `./types`, and the
 * settings they print with. Re-exported from `./server`.
 */

import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/data/store";
import {
  billingDocumentLines,
  billingDocuments,
  billingPayments,
  catalogueEntries,
  organizations,
} from "@/db/schema";
import { isChallanType, readDelivery } from "./challan";
import { readCustomFieldValues } from "./custom-fields";
import { readBillingSettings, resolveInvoiceTemplate, type BillingSettings } from "./settings";
import type { SupplyType } from "./supply";
import { classicTemplate, readResolvedTemplate, type ResolvedTemplate } from "./templates";
import type {
  BillingCharge,
  BillingDocType,
  BillingDocument,
  BillingDocumentSummary,
  BillingExpense,
  BillingLine,
  BillingPayment,
  GstTreatment,
  PartySnapshot,
  SellerSnapshot,
  ShipToDetails,
  TransportDetails,
} from "./types";

/** The part of the caller's context reading needs. */
interface ReadScope {
  orgId: string;
  workspaceId: string;
}

export type DocumentRow = typeof billingDocuments.$inferSelect;

export async function loadBillingSettings(orgId: string): Promise<BillingSettings> {
  const [row] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  return readBillingSettings(row?.settings);
}

function iso(value: Date | string | null): string {
  if (!value) return "";
  return value instanceof Date ? value.toISOString() : value;
}

/**
 * The columns a list row needs. Lists select just these: the seller snapshot
 * carries the signature image, far too much to send 500 times over.
 */
export const summaryColumns = {
  id: billingDocuments.id,
  docType: billingDocuments.docType,
  status: billingDocuments.status,
  number: billingDocuments.number,
  fy: billingDocuments.fy,
  issueDate: billingDocuments.issueDate,
  dueDate: billingDocuments.dueDate,
  customerId: billingDocuments.customerId,
  customer: billingDocuments.customer,
  currency: billingDocuments.currency,
  exchangeRate: billingDocuments.exchangeRate,
  total: billingDocuments.total,
  amountPaid: billingDocuments.amountPaid,
  netAdjustment: billingDocuments.netAdjustment,
  taxTotal: billingDocuments.taxTotal,
  sourceDocumentId: billingDocuments.sourceDocumentId,
  createdAt: billingDocuments.createdAt,
  challanType: billingDocuments.challanType,
  returnable: billingDocuments.returnable,
};

export type SummaryRow = Pick<DocumentRow, keyof typeof summaryColumns>;

function cleanRate(rate: string | null | undefined): string {
  if (!rate) return "1";
  const s = String(rate).trim();
  if (!s) return "1";
  return s.includes(".") ? s.replace(/\.?0+$/, "") || "1" : s;
}

export function toSummary(row: SummaryRow): BillingDocumentSummary {
  return {
    id: row.id,
    docType: row.docType as BillingDocType,
    status: row.status,
    number: row.number,
    fy: row.fy,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    customerId: row.customerId,
    customer: row.customer as PartySnapshot,
    currency: row.currency || "INR",
    exchangeRate: cleanRate(row.exchangeRate),
    total: row.total,
    amountPaid: row.amountPaid,
    netAdjustment: row.netAdjustment ?? "0",
    taxTotal: row.taxTotal,
    sourceDocumentId: row.sourceDocumentId,
    createdAt: iso(row.createdAt),
    ...(row.docType === "delivery_challan"
      ? { challanType: isChallanType(row.challanType) ? row.challanType : "others", returnable: !!row.returnable }
      : {}),
  };
}

export function toPayment(row: typeof billingPayments.$inferSelect): BillingPayment {
  return {
    id: row.id,
    documentId: row.documentId,
    amount: row.amount,
    paidOn: row.paidOn,
    mode: row.mode,
    reference: row.reference,
    notes: row.notes,
    createdAt: iso(row.createdAt),
  };
}

export async function findDocumentRow(ctx: ReadScope, id: string) {
  const [row] = await db
    .select()
    .from(billingDocuments)
    .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)))
    .limit(1);
  return row ?? null;
}

/**
 * The signature a document prints. An issued document keeps the one it was
 * issued with, in its seller snapshot. A draft shows today's; so does a
 * document issued before signatures were kept with it, since there is none
 * of its own to show.
 */
export function documentSignature(row: Pick<DocumentRow, "status" | "seller">, settings: BillingSettings) {
  const seller = row.seller as SellerSnapshot | null;
  const kept = row.status !== "draft" && !!seller && typeof seller === "object" && "signatureUrl" in seller;
  return kept ? seller.signatureUrl || null : settings.signatureUrl || null;
}

/**
 * The template a document prints with. An issued invoice or note keeps the one
 * it was issued with; one issued before templates were kept prints Classic,
 * as it did then. A draft shows today's selection. Quotations print Classic.
 */
export function documentTemplate(
  row: Pick<DocumentRow, "status" | "docType" | "template">,
  settings: BillingSettings
): ResolvedTemplate {
  if (row.docType === "quotation") return classicTemplate();
  if (row.status === "draft") return resolveInvoiceTemplate(settings);
  return readResolvedTemplate(row.template) ?? classicTemplate();
}

/** The first image of each catalogue item, by id, for templates that show one. */
async function itemImages(workspaceId: string, itemIds: string[]): Promise<Map<string, string>> {
  if (itemIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: catalogueEntries.id,
      image: sql<string | null>`COALESCE(
        (SELECT m->>'dataUrl' FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(${catalogueEntries.data}->'media') = 'array' THEN ${catalogueEntries.data}->'media' ELSE '[]'::jsonb END
        ) m WHERE m->>'kind' = 'image' LIMIT 1),
        ${catalogueEntries.data}->>'imageDataUrl'
      )`,
    })
    .from(catalogueEntries)
    .where(and(eq(catalogueEntries.workspaceId, workspaceId), inArray(catalogueEntries.id, itemIds)));
  return new Map(rows.filter((r) => r.image).map((r) => [r.id, r.image as string]));
}

export async function loadDocument(ctx: ReadScope, id: string): Promise<BillingDocument | null> {
  const row = await findDocumentRow(ctx, id);
  if (!row) return null;

  const linked = [row.sourceDocumentId, row.adjustsDocumentId].filter((v): v is string => !!v);
  const [lines, payments, related, settings] = await Promise.all([
    db
      .select()
      .from(billingDocumentLines)
      .where(eq(billingDocumentLines.documentId, id))
      .orderBy(asc(billingDocumentLines.position)),
    db
      .select()
      .from(billingPayments)
      .where(eq(billingPayments.documentId, id))
      .orderBy(asc(billingPayments.paidOn), asc(billingPayments.createdAt)),
    // Conversions both ways, the invoice a note adjusts, and the notes on an invoice, in one query.
    db
      .select({
        id: billingDocuments.id,
        docType: billingDocuments.docType,
        number: billingDocuments.number,
        status: billingDocuments.status,
        issueDate: billingDocuments.issueDate,
        total: billingDocuments.total,
        sourceDocumentId: billingDocuments.sourceDocumentId,
        adjustsDocumentId: billingDocuments.adjustsDocumentId,
      })
      .from(billingDocuments)
      .where(
        and(
          eq(billingDocuments.workspaceId, ctx.workspaceId),
          or(
            linked.length > 0 ? inArray(billingDocuments.id, linked) : undefined,
            eq(billingDocuments.sourceDocumentId, id),
            eq(billingDocuments.adjustsDocumentId, id)
          )
        )
      ),
    loadBillingSettings(ctx.orgId),
  ]);

  const convertedFrom = row.sourceDocumentId
    ? related.find((r) => r.id === row.sourceDocumentId) ?? null
    : null;
  // A cancelled invoice keeps its link to the quotation, for the record, but
  // the quotation went back to open: it is not converted to that one any more.
  const convertedTo = !row.sourceDocumentId
    ? related.find((r) => r.sourceDocumentId === id && r.status !== "cancelled") ?? null
    : null;
  const adjusts = row.adjustsDocumentId ? related.find((r) => r.id === row.adjustsDocumentId) ?? null : null;
  const adjustments = related
    .filter((r) => r.adjustsDocumentId === id && (r.docType === "credit_note" || r.docType === "debit_note"))
    .map((r) => ({
      id: r.id,
      docType: r.docType as "credit_note" | "debit_note",
      number: r.number,
      status: r.status,
      total: r.total,
    }));

  const template = documentTemplate(row, settings);
  const images = template.options.display.showProductImages
    ? await itemImages(
        ctx.workspaceId,
        lines.map((l) => l.itemId).filter((v): v is string => !!v)
      )
    : new Map<string, string>();

  // The signature is sent once, as `signatureUrl`, not inside the seller too.
  const seller: SellerSnapshot = { ...(row.seller as SellerSnapshot) };
  delete seller.signatureUrl;

  return {
    ...toSummary(row),
    seller,
    placeOfSupply: row.placeOfSupply,
    isInterstate: row.isInterstate,
    reference: row.reference,
    notes: row.notes,
    terms: row.terms,
    subtotal: row.subtotal,
    discountTotal: row.discountTotal,
    taxableTotal: row.taxableTotal,
    cgstTotal: row.cgstTotal,
    sgstTotal: row.sgstTotal,
    igstTotal: row.igstTotal,
    cessTotal: row.cessTotal ?? "0",
    roundOff: row.roundOff,
    extraDiscount: row.extraDiscount,
    supplyType: (row.supplyType ?? "tax_invoice") as SupplyType,
    gstRegistrationId: row.gstRegistrationId ?? null,
    lutReference: row.lutReference ?? null,
    shipTo: (row.shipTo as ShipToDetails | null) ?? null,
    customFields: readCustomFieldValues(row.customFields),
    template,
    prefixId: row.prefixId ?? null,
    suffixId: row.suffixId ?? null,
    adjusts: adjusts ? { id: adjusts.id, number: adjusts.number, issueDate: adjusts.issueDate } : null,
    noteReason: row.noteReason ?? null,
    adjustments,
    sourceOrder: row.sourceOrderId ? { id: row.sourceOrderId, total: row.sourceOrderTotal ?? "0" } : null,
    charges: Array.isArray(row.charges) ? (row.charges as BillingCharge[]) : [],
    expenses: Array.isArray(row.expenses) ? (row.expenses as BillingExpense[]) : [],
    transport: (row.transport as TransportDetails | null) ?? null,
    signatureUrl: documentSignature(row, settings),
    lines: lines.map(
      (l): BillingLine => ({
        id: l.id,
        position: l.position,
        itemId: l.itemId,
        name: l.name,
        description: l.description,
        hsn: l.hsn,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        priceIncludesTax: l.priceIncludesTax,
        discountPercent: l.discountPercent,
        // numeric(6,2) reads back as "18.00"; the rate picker knows it as "18".
        taxRate: String(Number(l.taxRate)),
        cessRate: String(Number(l.cessRate ?? 0)),
        discountAmount: l.discountAmount,
        taxableValue: l.taxableValue,
        cgst: l.cgst,
        sgst: l.sgst,
        igst: l.igst,
        cess: l.cess ?? "0",
        total: l.total,
        gstTreatment: (l.gstTreatment as GstTreatment | null) ?? null,
        section: l.section ?? null,
        period: l.period ?? null,
        customFields: readCustomFieldValues(l.customFields),
        imageUrl: l.itemId ? images.get(l.itemId) ?? null : null,
      })
    ),
    payments: payments.map(toPayment),
    convertedFrom: convertedFrom
      ? {
          id: convertedFrom.id,
          number: convertedFrom.number,
          docType: convertedFrom.docType as BillingDocType,
          issueDate: convertedFrom.issueDate,
        }
      : null,
    convertedTo: convertedTo ? { id: convertedTo.id, number: convertedTo.number } : null,
    delivery: row.docType === "delivery_challan" ? readDelivery(row.delivery) : null,
  };
}
