/**
 * A document worked out from its input before it is saved: the parties, the
 * supply type, the place of supply and every total, from the server's own
 * arithmetic.
 */

import type { CompanyContext } from "./company";
import { CustomFieldError, snapshotCustomFields, type CustomFieldValue } from "./custom-fields";
import type { NoteBasis } from "./notes-server";
import { BillingInputError } from "./numbering";
import { GST_UNANSWERED_MESSAGE, eInvoiceMessage, type BillingRegistration } from "./registrations";
import type { BillingSettings } from "./settings";
import { chargesNoTax, computeForSupply, isExport, supplyTypeProblem, type SupplyType } from "./supply";
import { isNote, type BillingDocType, type PartySnapshot, type SellerSnapshot, type ShipToDetails } from "./types";
import type { BillingDocumentInput } from "./validation";

export const NO_SELLER_STATE_MESSAGE =
  "Your GST state is not set, so it is not known whether CGST + SGST or IGST applies. " +
  "Add your GSTIN in the organization profile or pick your GST state in billing settings. " +
  "You can still save this as a draft.";

/** Whether the tax split needs the seller's state: only when tax is charged inside India. */
function needsSellerState(type: SupplyType) {
  return !chargesNoTax(type) && !isExport(type);
}

/** What an already issued document keeps through an edit. */
export interface Kept {
  isInterstate: boolean;
  supplyType: SupplyType;
  customFields: CustomFieldValue[];
  lineFields: CustomFieldValue[][];
}

interface PrepareArgs {
  docType: BillingDocType;
  input: BillingDocumentInput;
  settings: BillingSettings;
  customer: PartySnapshot;
  seller: SellerSnapshot;
  roundOff: boolean;
  /** Whether the document is, or is becoming, more than a draft. */
  issued: boolean;
  /** Whether this save is the one that issues it: the checks that guard issue run now. */
  issuingNow: boolean;
  company: CompanyContext;
  registration: BillingRegistration | null;
  /** On a document already issued, what it keeps. */
  kept?: Kept;
  /** On a note, the invoice's customer, place of supply, split and supply type, which it follows. */
  follows?: NoteBasis["follows"];
}

/**
 * The issued fields a line keeps: those of the saved line it was edited from
 * (`stored`), none for a line added since (null), or by its own position when
 * the caller does not say.
 */
export function keptLineFields(kept: Kept | undefined, stored: number | null | undefined, position: number) {
  return stored === null ? undefined : kept?.lineFields[stored ?? position];
}

/**
 * Everything but the ids: the snapshots, the place of supply and the totals,
 * worked out here from the input so the browser's arithmetic is never trusted.
 */
export function prepare(a: PrepareArgs) {
  const { input, settings, customer, seller, kept, follows } = a;
  const requested: SupplyType = a.company.gstStatus === "unregistered" ? "bill_of_supply" : input.supplyType;
  const supplyType = kept?.supplyType ?? follows?.supplyType ?? requested;
  const placeOfSupply = follows ? follows.placeOfSupply : input.placeOfSupply;
  const fixedInterstate = kept?.isInterstate ?? follows?.isInterstate;

  if (a.issued && fixedInterstate === undefined && !seller.stateCode && needsSellerState(supplyType)) {
    throw new BillingInputError(NO_SELLER_STATE_MESSAGE);
  }
  if (a.issuingNow && !follows) {
    if (a.company.gstStatus === "unknown") throw new BillingInputError(GST_UNANSWERED_MESSAGE);
    const problem = supplyTypeProblem(supplyType, {
      sellerRegistered: !!seller.gstin,
      placeOfSupply,
      reverseChargeAllowed: a.company.reverseChargeAllowed,
    });
    if (problem) throw new BillingInputError(problem);
  }
  if (a.issuingNow && a.docType !== "quotation" && seller.gstin && a.registration?.eInvoiceApplicable) {
    throw new BillingInputError(eInvoiceMessage(a.registration));
  }

  const isInterstate = fixedInterstate ?? (!!seller.stateCode && seller.stateCode !== placeOfSupply);
  const computed = computeForSupply(input.lines, {
    supplyType,
    interstate: isInterstate,
    roundOff: a.roundOff,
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

  let customFields: CustomFieldValue[];
  let lineFields: CustomFieldValue[][];
  try {
    customFields = snapshotCustomFields(settings.customFields, "document", input.customFields ?? {}, {
      issuing: a.issuingNow,
      kept: kept?.customFields,
    });
    // Each line keeps the fields of the saved line it was edited from, so
    // removing a line above does not hand it another line's.
    lineFields = input.lines.map((l, i) =>
      snapshotCustomFields(settings.customFields, "line", l.customFields ?? {}, {
        issuing: a.issuingNow,
        kept: keptLineFields(kept, l.stored, i),
        where: `line ${i + 1}`,
      })
    );
  } catch (e) {
    if (e instanceof CustomFieldError) throw new BillingInputError(e.message);
    throw e;
  }

  const noTax = chargesNoTax(supplyType);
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
    // A bill of supply and an LUT export charge none, so none is kept.
    taxRate: noTax ? "0" : l.taxRate,
    cessRate: noTax ? "0" : l.cessRate || "0",
    discountAmount: computed.lines[i].discountAmount,
    // After the line's share of the extra discount.
    taxableValue: computed.lines[i].taxableValue,
    cgst: computed.lines[i].cgst,
    sgst: computed.lines[i].sgst,
    igst: computed.lines[i].igst,
    cess: computed.lines[i].cess,
    total: computed.lines[i].total,
    section: l.section,
    period: l.period,
    customFields: lineFields[i],
  }));

  const shipTo: ShipToDetails | null = input.shipTo
    ? {
        name: input.shipTo.name,
        address: input.shipTo.address,
        phone: input.shipTo.phone ?? null,
        stateCode: input.shipTo.stateCode || null,
      }
    : null;

  return {
    settings,
    lines,
    values: {
      issueDate: input.issueDate,
      dueDate: input.dueDate ?? null,
      customerId: follows ? follows.customerId : input.customerId ?? null,
      customer,
      seller,
      placeOfSupply,
      isInterstate,
      supplyType,
      gstRegistrationId: a.registration?.id ?? null,
      lutReference: supplyType === "export_lut" ? input.lutReference : null,
      shipTo,
      customFields,
      reference: input.reference,
      notes: input.notes,
      terms: input.terms,
      noteReason: isNote(a.docType) ? input.noteReason : null,
      charges: computed.charges,
      transport,
      subtotal: computed.totals.subtotal,
      discountTotal: computed.totals.discountTotal,
      taxableTotal: computed.totals.taxableTotal,
      cgstTotal: computed.totals.cgstTotal,
      sgstTotal: computed.totals.sgstTotal,
      igstTotal: computed.totals.igstTotal,
      cessTotal: computed.totals.cessTotal,
      taxTotal: computed.totals.taxTotal,
      roundOff: computed.totals.roundOff,
      extraDiscount: computed.totals.extraDiscount,
      total: computed.totals.total,
    },
  };
}
