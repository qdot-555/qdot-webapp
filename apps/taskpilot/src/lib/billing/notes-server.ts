/**
 * Credit and debit notes on the server: the invoice a note follows, the cap on
 * credit, and the net adjustment kept on the invoice.
 */

import { and, eq, inArray, ne } from "drizzle-orm";
import { billingDocuments } from "@/db/schema";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise, toPaise } from "./calc";
import { normalizeCurrencyCode } from "./currencies";
import { keptSeller } from "./kept";
import { creditRoom } from "./notes";
import { BillingInputError, type Tx } from "./numbering";
import type { DocumentRow } from "./read";
import type { BillingContext } from "./server";
import type { SupplyType } from "./supply";
import type { PartySnapshot, SellerSnapshot } from "./types";

/** The invoice a note adjusts, as the note must follow it. */
export interface NoteBasis {
  invoice: DocumentRow;
  customer: PartySnapshot;
  seller: SellerSnapshot;
  follows: {
    customerId: string | null;
    placeOfSupply: string | null;
    isInterstate: boolean;
    supplyType: SupplyType;
    currency: string;
    exchangeRate: string;
  };
  registrationId: string | null;
}

export async function noteBasis(executor: Pick<Tx, "select">, ctx: BillingContext, invoiceId: string | null | undefined, lock = false) {
  if (!invoiceId) throw new BillingInputError("Pick the invoice this note adjusts.");
  const query = executor
    .select()
    .from(billingDocuments)
    .where(and(eq(billingDocuments.id, invoiceId), eq(billingDocuments.workspaceId, ctx.workspaceId)));
  const [invoice] = await (lock ? query.for("update") : query).limit(1);
  if (!invoice || invoice.docType !== "invoice") throw new BillingInputError("That invoice was not found.");
  if (invoice.status !== "active") {
    throw new BillingInputError(
      invoice.status === "draft"
        ? "Issue the invoice before raising a note against it."
        : `${invoice.number} is cancelled, so no note can be raised against it.`
    );
  }
  const basis: NoteBasis = {
    invoice,
    customer: invoice.customer as PartySnapshot,
    seller: keptSeller(invoice),
    follows: {
      customerId: invoice.customerId,
      placeOfSupply: invoice.placeOfSupply,
      isInterstate: invoice.isInterstate,
      supplyType: invoice.supplyType as SupplyType,
      currency: normalizeCurrencyCode(invoice.currency),
      exchangeRate: invoice.exchangeRate ? String(invoice.exchangeRate) : "1",
    },
    registrationId: invoice.gstRegistrationId,
  };
  return basis;
}

async function issuedNotesOn(tx: Pick<Tx, "select">, invoiceId: string, exceptId: string | null) {
  return tx
    .select({ docType: billingDocuments.docType, total: billingDocuments.total })
    .from(billingDocuments)
    .where(
      and(
        eq(billingDocuments.adjustsDocumentId, invoiceId),
        eq(billingDocuments.status, "active"),
        inArray(billingDocuments.docType, ["credit_note", "debit_note"]),
        exceptId ? ne(billingDocuments.id, exceptId) : undefined
      )
    );
}

/**
 * Refuse a note that would leave its invoice's credit notes worth more than the
 * invoice: a credit note bigger than what is left, or a debit note edited down
 * below the credit it made room for. Checked as a note is issued or edited.
 */
export async function checkCreditCap(
  tx: Tx,
  invoice: DocumentRow,
  note: { docType: string; total: string },
  exceptId: string | null
) {
  const room = creditRoom(invoice.total, await issuedNotesOn(tx, invoice.id, exceptId));
  const total = toPaise(note.total);
  const currency = normalizeCurrencyCode(invoice.currency);
  if (note.docType === "credit_note" && total > room) {
    throw new BillingInputError(
      `This credit note is ${formatCurrency(formatPaise(total), currency)}, more than the ${formatCurrency(formatPaise(Math.max(room, 0)), currency)} left on ${invoice.number}.`
    );
  }
  if (note.docType === "debit_note" && room + total < 0) {
    throw new BillingInputError(
      `At ${formatCurrency(formatPaise(total), currency)}, this debit note leaves the credit notes on ${invoice.number} worth more than the invoice. Cancel a credit note first.`
    );
  }
}

/** Re-add the notes issued against an invoice into its `net_adjustment`. */
export async function refreshNetAdjustment(tx: Tx, invoiceId: string) {
  const notes = await issuedNotesOn(tx, invoiceId, null);
  const net = notes.reduce(
    (sum, n) => sum + (n.docType === "debit_note" ? toPaise(n.total) : -toPaise(n.total)),
    0
  );
  await tx
    .update(billingDocuments)
    .set({ netAdjustment: formatPaise(net), updatedAt: new Date() })
    .where(eq(billingDocuments.id, invoiceId));
}

/** Whether an invoice has notes against it that are issued; it cannot be cancelled or edited while it does. */
export async function hasIssuedNotes(tx: Pick<Tx, "select">, invoiceId: string) {
  return (await issuedNotesOn(tx, invoiceId, null)).length > 0;
}
