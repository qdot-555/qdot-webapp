/**
 * What a document keeps through an edit: the seller and the customer as they
 * were when it was issued, or as picked today while it is a draft.
 */

import { stateCodeFromGstin } from "./gst-states";
import { BillingInputError } from "./numbering";
import type { DocumentRow } from "./read";
import type { PartySnapshot, SellerSnapshot } from "./types";
import type { BillingDocumentInput } from "./validation";

export function requireCustomer(customer: PartySnapshot | null): PartySnapshot {
  if (!customer) throw new BillingInputError("That customer was not found in this workspace.");
  return customer;
}

/**
 * The seller an issued document keeps: the snapshot taken when it was issued,
 * not today's company profile. One saved before the state was recorded takes
 * it from its own GSTIN, never from today's settings: the tax split it was
 * issued with is kept anyway (see `prepare`).
 */
export function keptSeller(doc: Pick<DocumentRow, "seller">): SellerSnapshot {
  const stored = (doc.seller ?? {}) as SellerSnapshot;
  return { ...stored, stateCode: stored.stateCode || stateCodeFromGstin(stored.gstin) || null };
}

/**
 * The customer an issued document keeps: the snapshot taken when it was
 * issued, so a later change to the customer (or their removal) does not alter
 * an invoice already sent. Picking a different customer takes theirs as of now.
 * A document with no customer record (a shop order's buyer) keeps its buyer
 * until a customer is picked.
 */
export function keptCustomer(
  doc: Pick<DocumentRow, "customer" | "customerId">,
  input: Pick<BillingDocumentInput, "customerId">,
  today: PartySnapshot | null
): PartySnapshot {
  if (doc.customer && (doc.customerId ?? null) === (input.customerId ?? null)) return doc.customer as PartySnapshot;
  return requireCustomer(today);
}

/**
 * The customer a draft prints with: the one picked, as of today. A draft with
 * no customer record keeps the buyer it was opened with until one is picked.
 */
export function draftCustomer(
  doc: Pick<DocumentRow, "customer" | "customerId">,
  input: Pick<BillingDocumentInput, "customerId">,
  today: PartySnapshot | null
): PartySnapshot {
  if (input.customerId) return requireCustomer(today);
  if (!doc.customerId && doc.customer) return doc.customer as PartySnapshot;
  throw new BillingInputError("Pick a customer.");
}
