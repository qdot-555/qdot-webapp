import { valuesById } from "./custom-fields";
import { BillingInputError } from "./numbering";
import type { BillingDocument } from "./types";
import type { BillingDocumentInput } from "./validation";

/** A saved document as input again, to save it anew (issuing a draft, converting a quotation). */
export function inputFromDocument(doc: BillingDocument): BillingDocumentInput {
  if ((!doc.customerId && !doc.customer?.name) || !doc.placeOfSupply) {
    throw new BillingInputError(`${doc.number} has no customer. Edit it first.`);
  }
  return {
    customerId: doc.customerId,
    supplyType: doc.supplyType,
    gstRegistrationId: doc.gstRegistrationId,
    prefixId: doc.prefixId,
    suffixId: doc.suffixId,
    lutReference: doc.lutReference,
    shipTo: doc.shipTo,
    customFields: valuesById(doc.customFields),
    adjustsDocumentId: doc.adjusts?.id ?? null,
    noteReason: doc.noteReason,
    challanType: doc.challanType ?? null,
    returnable: !!doc.returnable,
    issueDate: doc.issueDate,
    dueDate: doc.dueDate,
    placeOfSupply: doc.placeOfSupply,
    currency: doc.currency ?? "INR",
    exchangeRate: doc.exchangeRate ?? "1",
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
      cessRate: l.cessRate,
      gstTreatment: l.gstTreatment ?? null,
      section: l.section,
      period: l.period,
      customFields: valuesById(l.customFields),
    })),
    charges: doc.charges.map((c) => ({ name: c.name, amount: c.amount, taxRate: String(Number(c.taxRate)) })),
    expenses: doc.docType === "invoice" ? (doc.expenses ?? []).map((e) => ({ name: e.name, amount: e.amount })) : [],
    extraDiscount: doc.extraDiscount,
    transport: doc.transport,
    customNumber: null,
  };
}
