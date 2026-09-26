/**
 * Reading billing documents back: rows into the shapes in `./types`, and the
 * settings they print with. Re-exported from `./server`.
 */

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocumentLines, billingDocuments, billingPayments, organizations } from "@/db/schema";
import { readBillingSettings, type BillingSettings } from "./settings";
import type {
  BillingCharge,
  BillingDocType,
  BillingDocument,
  BillingDocumentSummary,
  BillingLine,
  BillingPayment,
  PartySnapshot,
  SellerSnapshot,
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
  total: billingDocuments.total,
  amountPaid: billingDocuments.amountPaid,
  taxTotal: billingDocuments.taxTotal,
  sourceDocumentId: billingDocuments.sourceDocumentId,
  createdAt: billingDocuments.createdAt,
};

export type SummaryRow = Pick<DocumentRow, keyof typeof summaryColumns>;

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
    total: row.total,
    amountPaid: row.amountPaid,
    taxTotal: row.taxTotal,
    sourceDocumentId: row.sourceDocumentId,
    createdAt: iso(row.createdAt),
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

export async function loadDocument(ctx: ReadScope, id: string): Promise<BillingDocument | null> {
  const row = await findDocumentRow(ctx, id);
  if (!row) return null;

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
    // Both directions of a conversion, in one query.
    db
      .select({
        id: billingDocuments.id,
        number: billingDocuments.number,
        status: billingDocuments.status,
        sourceDocumentId: billingDocuments.sourceDocumentId,
      })
      .from(billingDocuments)
      .where(
        and(
          eq(billingDocuments.workspaceId, ctx.workspaceId),
          row.sourceDocumentId
            ? inArray(billingDocuments.id, [row.sourceDocumentId])
            : eq(billingDocuments.sourceDocumentId, id)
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
    roundOff: row.roundOff,
    extraDiscount: row.extraDiscount,
    charges: Array.isArray(row.charges) ? (row.charges as BillingCharge[]) : [],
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
        discountAmount: l.discountAmount,
        taxableValue: l.taxableValue,
        cgst: l.cgst,
        sgst: l.sgst,
        igst: l.igst,
        total: l.total,
      })
    ),
    payments: payments.map(toPayment),
    convertedFrom: convertedFrom ? { id: convertedFrom.id, number: convertedFrom.number } : null,
    convertedTo: convertedTo ? { id: convertedTo.id, number: convertedTo.number } : null,
  };
}
