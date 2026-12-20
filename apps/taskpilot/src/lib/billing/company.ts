/**
 * The company as billing sees it: its profile, its active GST registrations,
 * whether it has said it has a GSTIN, and the parties a document prints.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { companyGstRegistrations, companyProfiles, customers, organizations } from "@/db/schema";
import { stateCodeFromGstin } from "./gst-states";
import { BillingInputError } from "./numbering";
import {
  billingRegistrations,
  deductorGstins,
  gstStatusOf,
  type BillingRegistration,
  type CompanyFacts,
  type GstStatus,
} from "./registrations";
import type { BillingSettings } from "./settings";
import type { PartySnapshot, SellerSnapshot } from "./types";

/** The company as billing needs it: its profile, its GSTINs, and whether it has said it has one. */
export interface CompanyContext {
  profile: typeof companyProfiles.$inferSelect | undefined;
  orgName: string;
  registrations: BillingRegistration[];
  /** TDS deductor GSTINs ("D" as the 14th character): for GSTR-7 only. */
  deductorGstins: string[];
  gstStatus: GstStatus;
  reverseChargeAllowed: boolean;
}

function yesNo(bag: unknown, key: string): string | null {
  const v = bag && typeof bag === "object" ? (bag as Record<string, unknown>)[key] : null;
  return typeof v === "string" ? v : null;
}

export async function loadCompany(orgId: string): Promise<CompanyContext> {
  const [profile] = await db.select().from(companyProfiles).where(eq(companyProfiles.orgId, orgId)).limit(1);
  const [org] = await db
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  const rows = await db
    .select({
      id: companyGstRegistrations.id,
      gstin: companyGstRegistrations.gstin,
      state: companyGstRegistrations.state,
      isPrimary: companyGstRegistrations.isPrimary,
      registrationStatus: companyGstRegistrations.registrationStatus,
      eInvoiceApplicable: companyGstRegistrations.eInvoiceApplicable,
      registrationType: companyGstRegistrations.registrationType,
    })
    .from(companyGstRegistrations)
    .where(eq(companyGstRegistrations.orgId, orgId));
  const facts: CompanyFacts = {
    profileGstin: profile?.gstNumber ?? null,
    enableGst: yesNo(profile?.companyFeatures, "enableGst"),
    reverseChargeApplicable: yesNo(profile?.gstRateDetails, "reverseChargeApplicable"),
    registrations: Array.isArray(rows) ? rows : [],
  };
  return {
    profile,
    orgName: org?.name ?? "",
    registrations: billingRegistrations(facts),
    deductorGstins: deductorGstins(facts),
    gstStatus: gstStatusOf(facts),
    reverseChargeAllowed: facts.reverseChargeApplicable === "true",
  };
}

/** The registration a document is supplied under: the one asked for, else the primary. */
export function pickRegistration(company: CompanyContext, id: string | null): BillingRegistration | null {
  if (!id) return company.registrations.find((r) => r.id === null) ?? null;
  const found = company.registrations.find((r) => r.id === id);
  if (!found) throw new BillingInputError("That GSTIN is not one of your active GST registrations.");
  return found;
}

/** The company profile as it should print on a document today, under one registration. */
export function sellerSnapshot(
  company: CompanyContext,
  settings: BillingSettings,
  registration: BillingRegistration | null
): SellerSnapshot {
  const { profile } = company;
  const gstin = registration?.gstin ?? null;
  const hasBank = Object.values(settings.bank).some((v) => v.trim() !== "");
  const stateCode =
    registration && registration.id !== null
      ? registration.stateCode
      : settings.stateCode || registration?.stateCode || stateCodeFromGstin(gstin);

  return {
    name: profile?.companyName || company.orgName || "",
    gstin,
    pan: profile?.panNumber || null,
    address: profile?.billingAddress || profile?.address || null,
    phone: profile?.companyPhone || null,
    email: profile?.companyEmail || null,
    // Uploaded in Billing settings; otherwise the organization profile's URL.
    logoUrl: settings.logoUrl || profile?.logoUrl || null,
    stateCode: stateCode || null,
    tradeName: profile?.tradeName || null,
    dispatchAddress: profile?.shippingAddress || null,
    bank: hasBank ? settings.bank : null,
    // Kept with the rest, so a reprint shows the signature it was issued with.
    signatureUrl: settings.signatureUrl || null,
  };
}

/** The customer, from this workspace only, as it should print on a document. */
export async function customerSnapshot(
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
