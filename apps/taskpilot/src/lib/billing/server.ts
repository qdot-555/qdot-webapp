/**
 * Server side of billing: who may do what, numbering, snapshots, and turning
 * rows into the shapes in `./types`. Route handlers stay thin by calling here.
 */

import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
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
import { computeDocument, keptRoundOff, toPaise } from "./calc";
import { stateCodeFromGstin } from "./gst-states";
import {
  BillingInputError,
  BillingPermissionError,
  claimCustomNumber,
  fyOf,
  numberFor,
  type Tx,
} from "./numbering";
import { findDocumentRow, loadBillingSettings, loadDocument, type DocumentRow } from "./read";
import { BILLING_SETTINGS_KEY, type BillingSettings } from "./settings";
import {
  DRAFT_NUMBER_PREFIX,
  todayIst,
  type BillingDocType,
  type BillingDocument,
  type PartySnapshot,
  type SellerSnapshot,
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

export { BillingInputError, BillingPermissionError, peekNumber } from "./numbering";
export {
  documentSignature,
  findDocumentRow,
  loadBillingSettings,
  loadDocument,
  summaryColumns,
  toPayment,
  toSummary,
} from "./read";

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

/**
 * Replace the billing key, leaving everything else in the settings blob alone.
 * One UPDATE with jsonb_set, not a read and a write: a save of another key at
 * the same time (catalogue access) is never overwritten with a stale copy.
 */
export async function saveBillingSettings(orgId: string, billing: BillingSettings) {
  const current = sql`CASE WHEN jsonb_typeof(${organizations.settings}) = 'object' THEN ${organizations.settings} ELSE '{}'::jsonb END`;
  const updated = await db
    .update(organizations)
    .set({
      settings: sql`jsonb_set(${current}, ARRAY[${BILLING_SETTINGS_KEY}::text], ${JSON.stringify(billing)}::jsonb)`,
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, orgId))
    .returning({ id: organizations.id });
  return updated.length > 0;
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
    // Kept with the rest, so a reprint shows the signature it was issued with.
    signatureUrl: settings.signatureUrl || null,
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
 * What a save reads before it starts: the settings, the customer, and the
 * seller as of today. The customer is null when it is gone from the workspace;
 * an issued document that keeps its own snapshot does not need it.
 */
async function gather(ctx: BillingContext, input: BillingDocumentInput) {
  const settings = await loadBillingSettings(ctx.orgId);
  const customer = await customerSnapshot(ctx.workspaceId, input.customerId);
  const seller = await sellerSnapshot(ctx.orgId, settings);
  return { settings, customer, seller };
}


function requireCustomer(customer: PartySnapshot | null): PartySnapshot {
  if (!customer) throw new BillingInputError("That customer was not found in this workspace.");
  return customer;
}

export const NO_SELLER_STATE_MESSAGE =
  "Your GST state is not set, so it is not known whether CGST + SGST or IGST applies. " +
  "Add your GSTIN in the organization profile or pick your GST state in billing settings. " +
  "You can still save this as a draft.";

/**
 * The seller an issued document keeps: the snapshot taken when it was issued,
 * not today's company profile. One saved before the state was recorded takes
 * it from its own GSTIN, never from today's settings: the tax split it was
 * issued with is kept anyway (see `prepare`).
 */
export function keptSeller(doc: DocumentRow): SellerSnapshot {
  const stored = (doc.seller ?? {}) as SellerSnapshot;
  return { ...stored, stateCode: stored.stateCode || stateCodeFromGstin(stored.gstin) || null };
}

/**
 * The customer an issued document keeps: the snapshot taken when it was
 * issued, so a later change to the customer (or their removal) does not alter
 * an invoice already sent. Picking a different customer takes theirs as of now.
 */
export function keptCustomer(doc: DocumentRow, input: BillingDocumentInput, today: PartySnapshot | null): PartySnapshot {
  if (doc.customer && doc.customerId === input.customerId) return doc.customer as PartySnapshot;
  return requireCustomer(today);
}

/**
 * Everything but the ids: the snapshots, the place of supply and the totals,
 * worked out here from the input so the browser's arithmetic is never trusted.
 *
 * `issued` is whether the document is (or is becoming) more than a draft. Such
 * a document needs the seller's state: without it, CGST + SGST would be charged
 * on every sale, interstate ones included. `keptInterstate` is the split an
 * already issued document has, which an edit keeps rather than works out again.
 */
function prepare(
  input: BillingDocumentInput,
  settings: BillingSettings,
  parties: { customer: PartySnapshot; seller: SellerSnapshot },
  roundOff: boolean,
  issued: boolean,
  keptInterstate?: boolean
) {
  const { customer, seller } = parties;
  if (issued && keptInterstate === undefined && !seller.stateCode) throw new BillingInputError(NO_SELLER_STATE_MESSAGE);
  const isInterstate = keptInterstate ?? (!!seller.stateCode && seller.stateCode !== input.placeOfSupply);
  const computed = computeDocument(input.lines, {
    interstate: isInterstate,
    roundOff,
    charges: input.charges,
    extraDiscount: input.extraDiscount,
  });
  if (computed.tooLarge) {
    throw new BillingInputError("That total is too large to save. Check the quantities and prices.");
  }
  if (computed.discountTooLarge) {
    throw new BillingInputError("The extra discount is more than the taxable value of the bill.");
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
    // After the line's share of the extra discount.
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
  /** The quotation this converts, as it was when its lines were read. */
  source: { id: string; readAt: Date } | null = null
): Promise<string> {
  const gathered = await gather(ctx, input);
  const fy = fyOf(input.issueDate);
  const draft = !!input.draft && !source;
  const prepared = prepare(
    input,
    gathered.settings,
    { customer: requireCustomer(gathered.customer), seller: gathered.seller },
    gathered.settings.roundOff,
    !draft
  );
  const payment = checkOpeningPayment(docType, input, prepared.values.total);

  return db.transaction(async (tx) => {
    if (source) {
      // Claim the quotation first, so two people converting it at once cannot
      // both get an invoice out of it. Only the copy that was read: one saved
      // since would give an invoice with lines the quotation no longer has.
      const claimed = await tx
        .update(billingDocuments)
        .set({ status: "converted", updatedAt: new Date(), updatedByUserId: ctx.userId })
        .where(
          and(
            eq(billingDocuments.id, source.id),
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, "quotation"),
            eq(billingDocuments.status, "open"),
            // A row never edited has Postgres's now(), in microseconds; the
            // copy read came back in milliseconds.
            sql`date_trunc('milliseconds', ${billingDocuments.updatedAt}) = ${source.readAt}`
          )
        )
        .returning({ id: billingDocuments.id });
      if (claimed.length === 0) {
        throw new BillingInputError(
          "This quotation was changed or converted while it was being converted. Check it and try again."
        );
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
        sourceDocumentId: source?.id ?? null,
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
  settings: BillingSettings,
  customNumber: string | null = null
) {
  const fy = fyOf(issueDate);
  const docType = doc.docType as BillingDocType;
  const { number, sequence } = await numberFor(tx, ctx, docType, fy, settings, customNumber, doc.id);
  await tx
    .update(billingDocuments)
    .set({ status: issuedStatus(docType), number, fy, sequence, updatedAt: new Date(), updatedByUserId: ctx.userId })
    .where(eq(billingDocuments.id, doc.id));
  return number;
}

/** A saved document as input again, to save it anew (issuing a draft, converting a quotation). */
export function inputFromDocument(doc: BillingDocument): BillingDocumentInput {
  if (!doc.customerId || !doc.placeOfSupply) {
    throw new BillingInputError(`${doc.number} has no customer. Edit it first.`);
  }
  return {
    customerId: doc.customerId,
    issueDate: doc.issueDate,
    dueDate: doc.dueDate,
    placeOfSupply: doc.placeOfSupply,
    reference: doc.reference,
    notes: doc.notes,
    terms: doc.terms,
    lines: doc.lines.map((l) => ({
      itemId: l.itemId,
      name: l.name,
      description: l.description,
      hsn: l.hsn,
      unit: l.unit,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      priceIncludesTax: l.priceIncludesTax,
      discountPercent: l.discountPercent,
      taxRate: l.taxRate,
    })),
    charges: doc.charges.map((c) => ({ name: c.name, amount: c.amount, taxRate: String(Number(c.taxRate)) })),
    extraDiscount: doc.extraDiscount,
    transport: doc.transport,
    customNumber: null,
  };
}

/**
 * Issue a draft as it stands. It is worked out again first, against the
 * seller as of now: that is the snapshot the issued document keeps.
 */
export async function finalizeDraft(ctx: BillingContext, id: string): Promise<string> {
  // Taken before the copy is read: a save in between or after shows as a newer
  // `updatedAt` under the lock, and the issue stops rather than undo that save.
  const readAt = (await findDocumentRow(ctx, id))?.updatedAt.toISOString();
  const doc = await loadDocument(ctx, id);
  if (!doc || !readAt) throw new BillingInputError("Document not found.");
  if (doc.status !== "draft") throw new BillingInputError(`${doc.number} has already been issued.`);
  return saveDocument(ctx, id, { ...inputFromDocument(doc), draft: false }, { onlyDraft: true, readAt });
}

/**
 * Rewrite a document's contents. The number stays, so the date has to stay in
 * the financial year the number was issued for. Changing the number of an
 * issued document is for owners and admins.
 */
export async function updateDocument(
  ctx: BillingContext,
  id: string,
  input: BillingDocumentInput
): Promise<void> {
  await saveDocument(ctx, id, input);
}

/** `updateDocument`, returning the number the document ends up with. */
async function saveDocument(
  ctx: BillingContext,
  id: string,
  input: BillingDocumentInput,
  /**
   * `onlyDraft`: refuse a document already issued. `readAt`: the `updatedAt` of
   * the copy the input was built from; a save since then means that copy is
   * stale, and saving it would undo the other save.
   */
  { onlyDraft = false, readAt }: { onlyDraft?: boolean; readAt?: string } = {}
): Promise<string> {
  const gathered = await gather(ctx, input);

  return db.transaction(async (tx) => {
    const [doc] = await tx
      .select()
      .from(billingDocuments)
      .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)))
      .for("update")
      .limit(1);
    if (!doc) throw new BillingInputError("Document not found.");
    if (onlyDraft && doc.status !== "draft") throw new BillingInputError(`${doc.number} has already been issued.`);
    if (readAt && doc.updatedAt.toISOString() !== readAt) {
      throw new BillingInputError(`${doc.number} was changed while it was being issued. Check it and issue it again.`);
    }
    if (doc.status === "cancelled" || doc.status === "converted") {
      throw new BillingInputError(`A ${doc.status} document cannot be edited.`);
    }
    if (input.payment) {
      throw new BillingInputError("Record payments against a saved invoice from its page.");
    }
    const wasDraft = doc.status === "draft";
    const renumbers = !wasDraft && !!input.customNumber && input.customNumber !== doc.number;
    if (renumbers && !ctx.canManage) {
      throw new BillingPermissionError("Only owners and admins can change the number of an issued document.");
    }
    // A draft is printed with the seller as it is today, and issuing one takes
    // that as its snapshot; an issued document keeps the one it was issued with.
    // The same goes for the customer and the round-off.
    const seller = wasDraft ? gathered.seller : keptSeller(doc);
    const customer = wasDraft ? requireCustomer(gathered.customer) : keptCustomer(doc, input, gathered.customer);
    const roundOff = wasDraft ? gathered.settings.roundOff : keptRoundOff(doc, gathered.settings.roundOff);
    // The place of supply decides CGST + SGST or IGST, so an issued document
    // keeps it, and the split it was issued with.
    if (!wasDraft && input.placeOfSupply !== doc.placeOfSupply) {
      throw new BillingInputError(
        `${doc.number} has been issued, so its place of supply can't change. Cancel it and issue a new one.`
      );
    }
    const prepared = prepare(
      input,
      gathered.settings,
      { customer, seller },
      roundOff,
      !(wasDraft && input.draft),
      wasDraft ? undefined : doc.isInterstate
    );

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
      return issueDraft(tx, ctx, doc, input.issueDate, prepared.settings, input.customNumber);
    }
    if (renumbers && input.customNumber) {
      // The old number stays used, so the gap it leaves is visible rather than
      // handed out again.
      const docType = doc.docType as BillingDocType;
      const { number, sequence } = await claimCustomNumber(
        tx, ctx, docType, doc.fy, prepared.settings, input.customNumber, doc.id
      );
      await tx.update(billingDocuments).set({ number, sequence }).where(eq(billingDocuments.id, id));
      return number;
    }
    return doc.number;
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

/** Turn a thrown error into the response to send; unexpected ones are logged. */
export function billingFailure(e: unknown, what: string) {
  if (e instanceof BillingInputError) return billingError(e.message, 400);
  if (e instanceof BillingPermissionError) return billingError(e.message, 403);
  // Two saves claiming the same typed number at once: the unique index wins.
  const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
  if (code === "23505") return billingError("That number was just used. Pick another number.", 409);
  console.error(`Billing: ${what} failed:`, e);
  return billingError(`Could not ${what}. Please try again.`, 500);
}
