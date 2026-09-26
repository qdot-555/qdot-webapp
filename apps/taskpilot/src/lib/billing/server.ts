/**
 * Server side of billing: who may do what, numbering, snapshots, and turning
 * rows into the shapes in `./types`. Route handlers stay thin by calling here.
 */

import { NextResponse } from "next/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/data/store";
import {
  billingDocumentLines,
  billingDocuments,
  billingPayments,
  companyProfiles,
  customers,
  organizations,
} from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";
import { canEditBilling, canManageBilling, type OrgMembershipRole } from "@/lib/auth/roles";
import { computeDocument, toPaise } from "./calc";
import { stateCodeFromGstin } from "./gst-states";
import { BillingInputError, claimCustomNumber, fyOf, numberFor, type Tx } from "./numbering";
import {
  readBillingSettings,
  writeBillingSettings,
  type BillingSettings,
} from "./settings";
import {
  DRAFT_NUMBER_PREFIX,
  todayIst,
  type BillingCharge,
  type BillingDocType,
  type BillingDocument,
  type BillingDocumentSummary,
  type BillingLine,
  type BillingPayment,
  type PartySnapshot,
  type SellerSnapshot,
  type TransportDetails,
} from "./types";
import type { BillingDocumentInput } from "./validation";

export interface BillingContext {
  userId: string;
  orgId: string;
  workspaceId: string;
  role: OrgMembershipRole;
  canEdit: boolean;
  canManage: boolean;
}

export { BillingInputError, peekNumber } from "./numbering";

export function billingError(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Ids reach Postgres as uuids; anything else would fail there as a 500. */
export function isUuid(value: string | null | undefined): value is string {
  return !!value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * The caller's billing context, or the response to send instead.
 *
 * Billing belongs to an organization: the customers it bills are org records,
 * so a personal workspace is turned away with a message rather than a 500.
 */
export async function requireBillingContext(): Promise<
  { ctx: BillingContext; response?: never } | { ctx?: never; response: NextResponse }
> {
  const user = await getServerUser();
  if (!user) return { response: billingError("Unauthorized", 401) };

  const ctx = await getUserContext();
  const ws = ctx?.activeWorkspace;
  if (!ws) return { response: billingError("No active workspace. Please select a workspace.", 400) };
  if (ws.type !== "organization" || !ws.orgId) {
    return { response: billingError("Billing needs an organization workspace.", 400) };
  }

  return {
    ctx: {
      userId: user.id,
      orgId: ws.orgId,
      workspaceId: ws.id,
      role: ws.role,
      canEdit: canEditBilling(ws.role),
      canManage: canManageBilling(ws.role),
    },
  };
}

// --- Settings ---------------------------------------------------------------

export async function loadBillingSettings(orgId: string): Promise<BillingSettings> {
  const [row] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  return readBillingSettings(row?.settings);
}

/** Replace the billing key, leaving everything else in the settings blob alone. */
export async function saveBillingSettings(orgId: string, billing: BillingSettings) {
  const [row] = await db
    .select({ settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  if (!row) return false;
  await db
    .update(organizations)
    .set({ settings: writeBillingSettings(row.settings, billing), updatedAt: new Date() })
    .where(eq(organizations.id, orgId));
  return true;
}

// --- Parties ------------------------------------------------------------------

/** The company profile as it should print on a document today. */
export async function sellerSnapshot(
  orgId: string,
  settings: BillingSettings
): Promise<SellerSnapshot> {
  const [profile] = await db
    .select()
    .from(companyProfiles)
    .where(eq(companyProfiles.orgId, orgId))
    .limit(1);
  const [org] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);

  const gstin = profile?.gstNumber?.trim().toUpperCase() || null;
  const hasBank = Object.values(settings.bank).some((v) => v.trim() !== "");

  return {
    name: profile?.companyName || org?.name || "",
    gstin,
    pan: profile?.panNumber || null,
    address: profile?.billingAddress || profile?.address || null,
    phone: profile?.companyPhone || null,
    email: profile?.companyEmail || null,
    logoUrl: profile?.logoUrl || null,
    stateCode: settings.stateCode || stateCodeFromGstin(gstin),
    bank: hasBank ? settings.bank : null,
  };
}

/** The customer, from this workspace only, as it should print on a document. */
async function customerSnapshot(
  workspaceId: string,
  customerId: string
): Promise<PartySnapshot | null> {
  const [c] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.workspaceId, workspaceId)))
    .limit(1);
  if (!c || c.removedAt) return null;

  const gstin = c.gstin?.trim().toUpperCase() || null;
  return {
    name: c.companyName || c.customerName,
    contactName: c.companyName ? c.customerName : null,
    gstin,
    address: c.companyAddress,
    phone: c.companyPhone || c.phoneNumber,
    email: c.email,
    stateCode: stateCodeFromGstin(gstin),
  };
}

// --- Saving -------------------------------------------------------------------

/**
 * Everything but the ids: the snapshots, the place of supply and the totals,
 * worked out here from the input so the browser's arithmetic is never trusted.
 */
async function prepare(ctx: BillingContext, input: BillingDocumentInput) {
  const settings = await loadBillingSettings(ctx.orgId);
  const customer = await customerSnapshot(ctx.workspaceId, input.customerId);
  if (!customer) throw new BillingInputError("That customer was not found in this workspace.");

  const seller = await sellerSnapshot(ctx.orgId, settings);
  const isInterstate = !!seller.stateCode && seller.stateCode !== input.placeOfSupply;
  const computed = computeDocument(input.lines, {
    interstate: isInterstate,
    roundOff: settings.roundOff,
    charges: input.charges,
    extraDiscount: input.extraDiscount,
  });
  if (computed.tooLarge) {
    throw new BillingInputError("That total is too large to save. Check the quantities and prices.");
  }
  if (computed.discountTooLarge) {
    throw new BillingInputError("The extra discount is more than the bill.");
  }
  const transport =
    input.transport && Object.values(input.transport).some((v) => v) ? input.transport : null;

  const lines = input.lines.map((l, i) => ({
    position: i,
    itemId: l.itemId || null,
    name: l.name,
    description: l.description,
    hsn: l.hsn || null,
    unit: l.unit,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    priceIncludesTax: l.priceIncludesTax,
    discountPercent: l.discountPercent,
    taxRate: l.taxRate,
    discountAmount: computed.lines[i].discountAmount,
    taxableValue: computed.lines[i].taxableValue,
    cgst: computed.lines[i].cgst,
    sgst: computed.lines[i].sgst,
    igst: computed.lines[i].igst,
    total: computed.lines[i].total,
  }));

  return {
    settings,
    lines,
    values: {
      issueDate: input.issueDate,
      dueDate: input.dueDate ?? null,
      customerId: input.customerId,
      customer,
      seller,
      placeOfSupply: input.placeOfSupply,
      isInterstate,
      reference: input.reference,
      notes: input.notes,
      terms: input.terms,
      charges: computed.charges,
      transport,
      ...computed.totals,
    },
  };
}

/** The placeholder number a draft is saved under; unique, and never printed as final. */
function draftNumber() {
  return `${DRAFT_NUMBER_PREFIX}${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

function issuedStatus(docType: BillingDocType) {
  return docType === "invoice" ? "active" : "open";
}

/** Checks on a payment made as the invoice is saved, against the computed total. */
function checkOpeningPayment(
  docType: BillingDocType,
  input: BillingDocumentInput,
  total: string
) {
  const payment = input.payment;
  if (!payment) return null;
  if (docType !== "invoice") throw new BillingInputError("Only an invoice can take a payment.");
  if (toPaise(payment.amount) > toPaise(total)) {
    throw new BillingInputError("The payment is more than the invoice total.");
  }
  if (payment.paidOn > todayIst()) {
    throw new BillingInputError("The payment date cannot be in the future.");
  }
  return payment;
}

export async function createDocument(
  ctx: BillingContext,
  docType: BillingDocType,
  input: BillingDocumentInput,
  sourceDocumentId: string | null = null
): Promise<string> {
  const prepared = await prepare(ctx, input);
  const fy = fyOf(input.issueDate);
  const draft = !!input.draft && !sourceDocumentId;
  const payment = checkOpeningPayment(docType, input, prepared.values.total);

  return db.transaction(async (tx) => {
    if (sourceDocumentId) {
      // Claim the quotation first, so two people converting it at once cannot
      // both get an invoice out of it.
      const claimed = await tx
        .update(billingDocuments)
        .set({ status: "converted", updatedAt: new Date(), updatedByUserId: ctx.userId })
        .where(
          and(
            eq(billingDocuments.id, sourceDocumentId),
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, "quotation"),
            eq(billingDocuments.status, "open")
          )
        )
        .returning({ id: billingDocuments.id });
      if (claimed.length === 0) {
        throw new BillingInputError("Only an open quotation can be converted to an invoice.");
      }
    }

    // A draft takes no number, so abandoning one leaves no gap in the series.
    const { number, sequence } = draft
      ? { number: draftNumber(), sequence: 0 }
      : await numberFor(tx, ctx, docType, fy, prepared.settings, input.customNumber);
    const [doc] = await tx
      .insert(billingDocuments)
      .values({
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId,
        docType,
        status: draft ? "draft" : issuedStatus(docType),
        number,
        fy,
        sequence,
        sourceDocumentId,
        createdByUserId: ctx.userId,
        ...prepared.values,
      })
      .returning({ id: billingDocuments.id });

    await tx
      .insert(billingDocumentLines)
      .values(prepared.lines.map((l) => ({ ...l, documentId: doc.id })));

    if (payment) {
      await tx.insert(billingPayments).values({
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId,
        documentId: doc.id,
        amount: payment.amount,
        paidOn: payment.paidOn,
        mode: payment.mode,
        reference: payment.reference,
        notes: payment.notes,
        createdByUserId: ctx.userId,
      });
      await refreshAmountPaid(tx, doc.id);
    }
    return doc.id;
  });
}

/**
 * Give a draft its number and make it a live document. The year comes from the
 * date it carries now, since that is the date it is issued with.
 */
async function issueDraft(
  tx: Tx,
  ctx: BillingContext,
  doc: DocumentRow,
  issueDate: string,
  customNumber: string | null = null
) {
  const settings = await loadBillingSettings(ctx.orgId);
  const fy = fyOf(issueDate);
  const docType = doc.docType as BillingDocType;
  const { number, sequence } = await numberFor(tx, ctx, docType, fy, settings, customNumber, doc.id);
  await tx
    .update(billingDocuments)
    .set({ status: issuedStatus(docType), number, fy, sequence, updatedAt: new Date(), updatedByUserId: ctx.userId })
    .where(eq(billingDocuments.id, doc.id));
  return number;
}

/** Issue a draft as it stands. */
export async function finalizeDraft(ctx: BillingContext, id: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [doc] = await tx
      .select()
      .from(billingDocuments)
      .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)))
      .for("update")
      .limit(1);
    if (!doc) throw new BillingInputError("Document not found.");
    if (doc.status !== "draft") throw new BillingInputError(`${doc.number} has already been issued.`);
    return issueDraft(tx, ctx, doc, doc.issueDate);
  });
}

/**
 * Rewrite a document's contents. The number stays, so the date has to stay in
 * the financial year the number was issued for.
 */
export async function updateDocument(
  ctx: BillingContext,
  id: string,
  input: BillingDocumentInput
): Promise<void> {
  const prepared = await prepare(ctx, input);

  await db.transaction(async (tx) => {
    const [doc] = await tx
      .select()
      .from(billingDocuments)
      .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)))
      .for("update")
      .limit(1);
    if (!doc) throw new BillingInputError("Document not found.");
    if (doc.status === "cancelled" || doc.status === "converted") {
      throw new BillingInputError(`A ${doc.status} document cannot be edited.`);
    }
    if (input.payment) {
      throw new BillingInputError("Record payments against a saved invoice from its page.");
    }
    const wasDraft = doc.status === "draft";
    // A draft has no number yet, so its date is free to move between years.
    if (!wasDraft && fyOf(input.issueDate) !== doc.fy) {
      throw new BillingInputError(
        `${doc.number} belongs to FY ${doc.fy}. Keep the date inside that year, or create a new document.`
      );
    }
    if (Number(prepared.values.total) < Number(doc.amountPaid)) {
      throw new BillingInputError(
        "The new total is less than what has already been paid. Remove a payment first."
      );
    }
    if (doc.docType === "invoice") {
      const [first] = await tx
        .select({ paidOn: sql<string | null>`MIN(${billingPayments.paidOn})` })
        .from(billingPayments)
        .where(eq(billingPayments.documentId, id));
      if (first?.paidOn && input.issueDate > String(first.paidOn)) {
        throw new BillingInputError(
          "A payment on this invoice is dated before the new invoice date. Change the date or the payment."
        );
      }
    }

    await tx
      .update(billingDocuments)
      .set({
        ...prepared.values,
        ...(wasDraft ? { fy: fyOf(input.issueDate) } : {}),
        updatedAt: new Date(),
        updatedByUserId: ctx.userId,
      })
      .where(eq(billingDocuments.id, id));
    await tx.delete(billingDocumentLines).where(eq(billingDocumentLines.documentId, id));
    await tx.insert(billingDocumentLines).values(prepared.lines.map((l) => ({ ...l, documentId: id })));
    if (wasDraft && !input.draft) {
      await issueDraft(tx, ctx, doc, input.issueDate, input.customNumber);
    } else if (!wasDraft && input.customNumber && input.customNumber !== doc.number) {
      // Renumbering keeps the old number's place in the series used, so the
      // gap it leaves is visible rather than handed out again.
      const docType = doc.docType as BillingDocType;
      const { number, sequence } = await claimCustomNumber(
        tx, ctx, docType, doc.fy, prepared.settings, input.customNumber, doc.id
      );
      await tx.update(billingDocuments).set({ number, sequence }).where(eq(billingDocuments.id, id));
    }
  });
}

/** Re-add the payments against a document into its `amount_paid`. */
export async function refreshAmountPaid(tx: Tx, documentId: string) {
  await tx
    .update(billingDocuments)
    .set({
      amountPaid: sql`(SELECT COALESCE(SUM(${billingPayments.amount}), 0) FROM ${billingPayments} WHERE ${billingPayments.documentId} = ${documentId})`,
      updatedAt: new Date(),
    })
    .where(eq(billingDocuments.id, documentId));
}

// --- Reading ------------------------------------------------------------------

type DocumentRow = typeof billingDocuments.$inferSelect;

function iso(value: Date | string | null): string {
  if (!value) return "";
  return value instanceof Date ? value.toISOString() : value;
}

export function toSummary(row: DocumentRow): BillingDocumentSummary {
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

export async function findDocumentRow(ctx: BillingContext, id: string) {
  const [row] = await db
    .select()
    .from(billingDocuments)
    .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)))
    .limit(1);
  return row ?? null;
}

export async function loadDocument(ctx: BillingContext, id: string): Promise<BillingDocument | null> {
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
  const convertedTo = !row.sourceDocumentId
    ? related.find((r) => r.sourceDocumentId === id) ?? null
    : null;

  return {
    ...toSummary(row),
    seller: row.seller as SellerSnapshot,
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
    signatureUrl: settings.signatureUrl || null,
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

/** Turn a thrown error into the response to send; unexpected ones are logged. */
export function billingFailure(e: unknown, what: string) {
  if (e instanceof BillingInputError) return billingError(e.message, 400);
  // Two saves claiming the same typed number at once: the unique index wins.
  const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") return billingError("That number was just used. Pick another number.", 409);
  console.error(`Billing: ${what} failed:`, e);
  return billingError(`Could not ${what}. Please try again.`, 500);
}
