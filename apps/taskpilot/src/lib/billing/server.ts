/**
 * Server side of billing: who may do what, numbering, snapshots, and turning
 * rows into the shapes in `./types`. Route handlers stay thin by calling here.
 */

import { NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/data/store";
import {
  billingDocumentLines,
  billingDocuments,
  billingPayments,
  organizations,
} from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";
import { canEditBilling, canManageBilling, type OrgMembershipRole } from "@/lib/auth/roles";
import { keptRoundOff, toPaise } from "./calc";
import { readCustomFieldValues } from "./custom-fields";
import {
  BillingInputError,
  BillingPermissionError,
  claimCustomNumber,
  fyOf,
  numberFor,
  seriesFor,
  type Series,
  type Tx,
} from "./numbering";
import { customerSnapshot, loadCompany, pickRegistration, sellerSnapshot, type CompanyContext } from "./company";
import { normalizeCurrencyCode } from "./currencies";
import { challanInfo, isChallanType, selfConsignee } from "./challan";
import { draftCustomer, keptCustomer, keptSeller, requireCustomer } from "./kept";
import { inputFromDocument } from "./document-input";
import { prepare, type Kept } from "./prepare";
import { checkCreditCap, hasIssuedNotes, noteBasis, refreshNetAdjustment } from "./notes-server";
import { findDocumentRow, loadBillingSettings, loadDocument } from "./read";
import type { BillingRegistration } from "./registrations";
import { BILLING_SETTINGS_KEY, resolveInvoiceTemplate, type BillingSettings } from "./settings";
import type { SupplyType } from "./supply";
import {
  DRAFT_NUMBER_PREFIX,
  isChallan,
  isNote,
  issuedStatus,
  todayIst,
  type BillingDocType,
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
export { loadCompany, pickRegistration, sellerSnapshot, type CompanyContext } from "./company";
export { inputFromDocument } from "./document-input";
export { NO_SELLER_STATE_MESSAGE } from "./prepare";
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

// --- Saving -------------------------------------------------------------------

/**
 * What a save reads before it starts: the settings, the customer, and the
 * company as of today. The customer is null when none is picked or it is gone
 * from the workspace; an issued document that keeps its own snapshot does not
 * need it.
 */
async function gather(ctx: BillingContext, input: BillingDocumentInput) {
  const settings = await loadBillingSettings(ctx.orgId);
  const customer = input.customerId ? await customerSnapshot(ctx.workspaceId, input.customerId) : null;
  const company = await loadCompany(ctx.orgId);
  return { settings, customer, company };
}

/** The placeholder number a draft is saved under; unique, and never printed as final. */
function draftNumber() {
  return `${DRAFT_NUMBER_PREFIX}${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

/** The template an issued document keeps; quotations print the Classic layout as they always have. */
function templateAtIssue(docType: BillingDocType, settings: BillingSettings) {
  return docType === "quotation" ? null : resolveInvoiceTemplate(settings);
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

function seriesOf(
  docType: BillingDocType,
  settings: BillingSettings,
  registration: BillingRegistration | null,
  choice: { prefixId?: string | null; suffixId?: string | null }
): Series {
  return seriesFor(docType, settings, { id: registration?.id ?? null, label: registration?.label ?? "" }, choice);
}

// --- Create, issue, edit -------------------------------------------------------------

/**
 * The consignee of a challan with no customer picked: the business itself,
 * for goods that stay its own (own use, a fair, line sales). Any other
 * document, or a challan whose purpose needs another party, gets null.
 */
function challanSelf(docType: BillingDocType, input: BillingDocumentInput, seller: SellerSnapshot): PartySnapshot | null {
  if (!isChallan(docType) || input.customerId || !isChallanType(input.challanType)) return null;
  return challanInfo(input.challanType).allowsSelf ? selfConsignee(seller) : null;
}

export interface CreateOptions {
  /**
   * The quotation or delivery challan this converts, as it was when its lines
   * were read, and the statuses it may be converted from.
   */
  source?: { id: string; readAt: Date; docType: "quotation" | "delivery_challan"; from: string[] } | null;
  /** A buyer with no customer record, such as a shop order's delivery name and address. */
  buyer?: PartySnapshot;
  /** The shop order this draft is opened from. */
  sourceOrder?: { id: string; total: string };
  /** Inside a transaction the caller already holds. */
  tx?: Tx;
}

export async function createDocument(
  ctx: BillingContext,
  docType: BillingDocType,
  input: BillingDocumentInput,
  options: CreateOptions = {}
): Promise<string> {
  const { source = null } = options;
  const gathered = await gather(ctx, input);
  const { settings, company } = gathered;
  const fy = fyOf(input.issueDate);
  const draft = !!input.draft && !source;
  const note = isNote(docType);
  const basis = note ? await noteBasis(db, ctx, input.adjustsDocumentId) : null;
  if (basis && input.issueDate < basis.invoice.issueDate) {
    throw new BillingInputError("A note cannot be dated before the invoice it adjusts.");
  }
  const registration = pickRegistration(company, basis ? basis.registrationId : input.gstRegistrationId);
  const seller = basis ? basis.seller : sellerSnapshot(company, settings, registration);
  const customer = basis
    ? basis.customer
    : gathered.customer ??
      challanSelf(docType, input, seller) ??
      options.buyer ??
      (input.customerId ? requireCustomer(null) : null);
  if (!customer) throw new BillingInputError(isChallan(docType) ? "Pick the consignee." : "Pick a customer.");
  const prepared = prepare({
    docType,
    input,
    settings,
    customer,
    seller,
    roundOff: basis ? keptRoundOff(basis.invoice, settings.roundOff) : settings.roundOff,
    issued: !draft,
    issuingNow: !draft,
    company,
    registration,
    follows: basis?.follows,
  });
  const payment = checkOpeningPayment(docType, input, prepared.values.total);
  const series = draft ? null : seriesOf(docType, settings, registration, input);

  const run = async (tx: Tx) => {
    if (source) {
      // Claim the quotation or challan first, so two people converting it at
      // once cannot both get an invoice out of it. Only the copy that was read:
      // one saved since would give an invoice with lines it no longer has.
      const claimed = await tx
        .update(billingDocuments)
        .set({ status: "converted", updatedAt: new Date(), updatedByUserId: ctx.userId })
        .where(
          and(
            eq(billingDocuments.id, source.id),
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.docType, source.docType),
            inArray(billingDocuments.status, source.from),
            // A row never edited has Postgres's now(), in microseconds; the
            // copy read came back in milliseconds. The driver takes the time
            // as text in a raw comparison, not as a Date.
            sql`date_trunc('milliseconds', ${billingDocuments.updatedAt}) = ${source.readAt.toISOString()}::timestamptz`
          )
        )
        .returning({ id: billingDocuments.id });
      if (claimed.length === 0) {
        const what = source.docType === "quotation" ? "quotation" : "delivery challan";
        throw new BillingInputError(
          `This ${what} was changed or converted while it was being converted. Check it and try again.`
        );
      }
    }
    if (basis && !draft) {
      // Locked so a cancel or another note on the invoice waits for this one.
      const locked = await noteBasis(tx, ctx, basis.invoice.id, true);
      // The note was built from a copy read before the lock; both copies come
      // back in milliseconds, so this compares like with like.
      if (locked.invoice.updatedAt.getTime() !== basis.invoice.updatedAt.getTime()) {
        throw new BillingInputError(
          `${basis.invoice.number} was changed while this note was being saved. Check it and try again.`
        );
      }
      if (docType === "credit_note") {
        await checkCreditCap(tx, locked.invoice, { docType, total: prepared.values.total }, null);
      }
    }

    // A draft takes no number, so abandoning one leaves no gap in the series.
    const { number, sequence } =
      draft || !series ? { number: draftNumber(), sequence: 0 } : await numberFor(tx, ctx, series, fy, input.customNumber);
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
        adjustsDocumentId: basis?.invoice.id ?? null,
        prefixId: input.prefixId ?? series?.prefixId ?? null,
        suffixId: input.suffixId ?? series?.suffixId ?? null,
        template: draft ? null : templateAtIssue(docType, settings),
        sourceOrderId: options.sourceOrder?.id ?? null,
        sourceOrderTotal: options.sourceOrder?.total ?? null,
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
    if (basis && !draft) await refreshNetAdjustment(tx, basis.invoice.id);
    return doc.id;
  };
  return options.tx ? run(options.tx) : db.transaction(run);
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
  const { settings, company } = gathered;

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
    if (doc.status === "cancelled" || doc.status === "converted" || doc.status === "returned") {
      throw new BillingInputError(`A ${doc.status} document cannot be edited.`);
    }
    if (input.payment) {
      throw new BillingInputError("Record payments against a saved invoice from its page.");
    }
    const docType = doc.docType as BillingDocType;
    const wasDraft = doc.status === "draft";
    const issuingNow = wasDraft && !input.draft;
    if (!wasDraft && docType === "invoice" && (await hasIssuedNotes(tx, id))) {
      throw new BillingInputError(
        `${doc.number} has credit or debit notes against it, so it cannot be edited. Adjust it with another note.`
      );
    }
    const renumbers = !wasDraft && !!input.customNumber && input.customNumber !== doc.number;
    if (renumbers && !ctx.canManage) {
      throw new BillingPermissionError("Only owners and admins can change the number of an issued document.");
    }
    // A note follows its invoice, whatever the input says about the parties.
    const basis = isNote(docType) ? await noteBasis(tx, ctx, doc.adjustsDocumentId, !(wasDraft && input.draft)) : null;
    if (basis && input.issueDate < basis.invoice.issueDate) {
      throw new BillingInputError("A note cannot be dated before the invoice it adjusts.");
    }
    const registration = wasDraft
      ? pickRegistration(company, basis ? basis.registrationId : input.gstRegistrationId)
      : company.registrations.find((r) => r.id === doc.gstRegistrationId) ?? null;
    // A draft is printed with the seller as it is today, and issuing one takes
    // that as its snapshot; an issued document keeps the one it was issued with.
    // The same goes for the customer and the round-off.
    const seller = basis ? basis.seller : wasDraft ? sellerSnapshot(company, settings, registration) : keptSeller(doc);
    // A challan keeps its purpose once issued, so whether it may go to the business itself does too.
    const self = challanSelf(docType, wasDraft ? input : { ...input, challanType: doc.challanType as typeof input.challanType }, seller);
    const customer = basis
      ? basis.customer
      : self
        ? self
        : wasDraft
          ? draftCustomer(doc, input, gathered.customer)
          : keptCustomer(doc, input, gathered.customer);
    const roundOff = wasDraft
      ? basis
        ? keptRoundOff(basis.invoice, settings.roundOff)
        : settings.roundOff
      : keptRoundOff(doc, settings.roundOff);
    // The place of supply decides CGST + SGST or IGST, so an issued document
    // keeps it, and the split it was issued with.
    if (!wasDraft && !basis && input.placeOfSupply !== doc.placeOfSupply) {
      throw new BillingInputError(
        `${doc.number} has been issued, so its place of supply can't change. Cancel it and issue a new one.`
      );
    }
    const docCurrency = normalizeCurrencyCode(doc.currency);
    if (!wasDraft && !basis && normalizeCurrencyCode(input.currency) !== docCurrency) {
      throw new BillingInputError(
        `${doc.number} has been issued, so its currency can't change. Cancel it and issue a new one.`
      );
    }
    let kept: Kept | undefined;
    if (!wasDraft) {
      const lineRows = await tx
        .select({ customFields: billingDocumentLines.customFields })
        .from(billingDocumentLines)
        .where(eq(billingDocumentLines.documentId, id))
        .orderBy(billingDocumentLines.position);
      kept = {
        isInterstate: doc.isInterstate,
        supplyType: (doc.supplyType ?? "tax_invoice") as SupplyType,
        currency: docCurrency,
        customFields: readCustomFieldValues(doc.customFields),
        lineFields: (Array.isArray(lineRows) ? lineRows : []).map((r) => readCustomFieldValues(r.customFields)),
        challanType: isChallanType(doc.challanType) ? doc.challanType : null,
      };
    }
    const prepared = prepare({
      docType,
      input,
      settings,
      customer,
      seller,
      roundOff,
      issued: !(wasDraft && input.draft),
      issuingNow,
      company,
      registration,
      kept,
      follows: basis?.follows,
    });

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
    if (docType === "invoice") {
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
    if (basis && !(wasDraft && input.draft)) {
      await checkCreditCap(tx, basis.invoice, { docType, total: prepared.values.total }, id);
    }

    const { gstRegistrationId: _reg, supplyType: _supply, ...issuedValues } = prepared.values;
    await tx
      .update(billingDocuments)
      .set({
        // An issued document keeps the registration and supply type it was issued under.
        ...(wasDraft ? prepared.values : issuedValues),
        ...(wasDraft
          ? { fy: fyOf(input.issueDate), prefixId: input.prefixId ?? null, suffixId: input.suffixId ?? null }
          : {}),
        ...(issuingNow ? { template: templateAtIssue(docType, settings) } : {}),
        updatedAt: new Date(),
        updatedByUserId: ctx.userId,
      })
      .where(eq(billingDocuments.id, id));
    await tx.delete(billingDocumentLines).where(eq(billingDocumentLines.documentId, id));
    await tx.insert(billingDocumentLines).values(prepared.lines.map((l) => ({ ...l, documentId: id })));
    if (issuingNow) {
      const fy = fyOf(input.issueDate);
      const series = seriesOf(docType, settings, registration, input);
      const { number, sequence } = await numberFor(tx, ctx, series, fy, input.customNumber, doc.id);
      await tx
        .update(billingDocuments)
        .set({
          status: issuedStatus(docType),
          number,
          fy,
          sequence,
          prefixId: series.prefixId,
          suffixId: series.suffixId,
          updatedAt: new Date(),
          updatedByUserId: ctx.userId,
        })
        .where(eq(billingDocuments.id, doc.id));
      if (basis) await refreshNetAdjustment(tx, basis.invoice.id);
      return number;
    }
    // Before the renumber returns: the note's total may have changed in the same save.
    if (basis && !wasDraft) await refreshNetAdjustment(tx, basis.invoice.id);
    if (renumbers && input.customNumber) {
      // The old number stays used, so the gap it leaves is visible rather than
      // handed out again.
      const series = docType === "quotation" ? seriesFor(docType, settings) : seriesOf(docType, settings, registration, {
        prefixId: doc.prefixId,
        suffixId: doc.suffixId,
      });
      const { number, sequence } = await claimCustomNumber(tx, ctx, series, doc.fy, input.customNumber, doc.id);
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
