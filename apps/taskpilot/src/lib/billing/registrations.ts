/**
 * The GST registrations a company bills under, and whether it has answered
 * the GSTIN question at all. Client-safe: the screens read the same shapes
 * the server works them out with.
 */

import { gstStateName, stateCodeFromGstin, stateCodeFromName } from "./gst-states";

/** One GSTIN the company can supply under. */
export interface BillingRegistration {
  /** Null for the primary registration: the company profile's GSTIN. */
  id: string | null;
  gstin: string | null;
  stateCode: string | null;
  /** "29ABCDE1234F1Z5 (Karnataka)", for pickers and messages. */
  label: string;
  eInvoiceApplicable: boolean;
}

/**
 * "registered": a GSTIN is on record. "unregistered": the company said it has
 * none. "unknown": it has never said, and the first invoice asks.
 */
export type GstStatus = "registered" | "unregistered" | "unknown";

/** What the company profile says, as far as billing needs it. */
export interface CompanyFacts {
  profileGstin: string | null;
  enableGst: string | null;
  reverseChargeApplicable: string | null;
  registrations: Array<{
    id: string;
    gstin: string | null;
    state: string;
    isPrimary: string | null;
    registrationStatus: string | null;
    eInvoiceApplicable: string | null;
  }>;
}

function labelOf(gstin: string | null, stateCode: string | null) {
  if (!gstin) return "No GSTIN";
  const state = gstStateName(stateCode) ?? stateCode;
  return state ? `${gstin} (${state})` : gstin;
}

/**
 * The registrations an invoice can be supplied under, primary first. The
 * profile's GSTIN is the primary one; a registration with that GSTIN, or one
 * marked primary when the profile has none, is the same registration and
 * lends it its e-invoice flag. Inactive or cancelled ones are left out.
 */
export function billingRegistrations(facts: CompanyFacts): BillingRegistration[] {
  const active = facts.registrations.filter(
    (r) => (r.registrationStatus ?? "Active") === "Active" && r.gstin?.trim()
  );
  const norm = (g: string | null) => g?.trim().toUpperCase() || null;
  const profileGstin = norm(facts.profileGstin);
  const primaryRow =
    active.find((r) => profileGstin && norm(r.gstin) === profileGstin) ??
    (profileGstin ? undefined : active.find((r) => r.isPrimary === "true"));
  const primaryGstin = profileGstin ?? norm(primaryRow?.gstin ?? null);

  const out: BillingRegistration[] = [];
  if (primaryGstin) {
    const stateCode = stateCodeFromGstin(primaryGstin) ?? stateCodeFromName(primaryRow?.state);
    out.push({
      id: null,
      gstin: primaryGstin,
      stateCode,
      label: labelOf(primaryGstin, stateCode),
      eInvoiceApplicable: primaryRow?.eInvoiceApplicable === "true",
    });
  }
  for (const r of active) {
    if (r === primaryRow || norm(r.gstin) === primaryGstin) continue;
    const gstin = norm(r.gstin);
    const stateCode = stateCodeFromGstin(gstin) ?? stateCodeFromName(r.state);
    out.push({
      id: r.id,
      gstin,
      stateCode,
      label: labelOf(gstin, stateCode),
      eInvoiceApplicable: r.eInvoiceApplicable === "true",
    });
  }
  return out;
}

export function gstStatusOf(facts: CompanyFacts): GstStatus {
  if (billingRegistrations(facts).length > 0) return "registered";
  return facts.enableGst === "false" ? "unregistered" : "unknown";
}

export const GST_UNANSWERED_MESSAGE =
  "Tell us whether your business has a GSTIN before issuing. Answer it at the top of the invoice. You can still save this as a draft.";

export function eInvoiceMessage(reg: BillingRegistration) {
  return (
    `E-invoicing is turned on for ${reg.label}. Generating an IRN is not available here, so this cannot be issued. ` +
    "Save it as a draft, or turn e-invoicing off for that registration in company settings."
  );
}
