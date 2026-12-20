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
  /** "29ABCDE1234F1ZW (Karnataka)", for pickers and messages. */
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
    registrationType?: string | null;
  }>;
}

/** The registration type a government body or notified person deducting GST TDS (section 51) holds. */
export const TDS_DEDUCTOR_TYPE = "Tax Deductor";

/**
 * A TDS deductor's GSTIN: built on its TAN, with "D" as the 14th character
 * (a supplier's has "Z").
 */
export function isDeductorGstin(gstin: string | null | undefined): boolean {
  const g = gstin?.trim().toUpperCase() ?? "";
  return g.length === 15 && g.charAt(13) === "D";
}

const isDeductor = (r: { registrationType?: string | null; gstin: string | null }) =>
  r.registrationType === TDS_DEDUCTOR_TYPE || isDeductorGstin(r.gstin);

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
  // A TDS deductor registration supplies nothing: it files GSTR-7 only, so it
  // is never a GSTIN an invoice or GSTR-1 goes out under.
  const active = facts.registrations.filter(
    (r) => (r.registrationStatus ?? "Active") === "Active" && r.gstin?.trim() && !isDeductor(r)
  );
  const norm = (g: string | null) => g?.trim().toUpperCase() || null;
  const profileGstin = isDeductorGstin(facts.profileGstin) ? null : norm(facts.profileGstin);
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

/** Active TDS deductor GSTINs: what a GSTR-7 can be filed under besides the supply ones. */
export function deductorGstins(facts: CompanyFacts): string[] {
  const out = facts.registrations
    .filter((r) => (r.registrationStatus ?? "Active") === "Active" && r.gstin?.trim() && isDeductor(r))
    .map((r) => r.gstin!.trim().toUpperCase());
  if (isDeductorGstin(facts.profileGstin)) out.push(facts.profileGstin!.trim().toUpperCase());
  return [...new Set(out)];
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
