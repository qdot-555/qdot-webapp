/**
 * Shared helpers for company-profile API routes.
 */

import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";

export const companyProfileIdSelect = {
  id: companyProfiles.id,
  orgId: companyProfiles.orgId,
  companyName: companyProfiles.companyName,
  gstNumber: companyProfiles.gstNumber,
  companyFeatures: companyProfiles.companyFeatures,
  cinNumber: companyProfiles.cinNumber,
  msmeRegistrationNumber: companyProfiles.msmeRegistrationNumber,
  msmeRegistrationType: companyProfiles.msmeRegistrationType,
  msmeCreditDays: companyProfiles.msmeCreditDays,
  gstRateDetails: companyProfiles.gstRateDetails,
  tdsDetails: companyProfiles.tdsDetails,
  tcsDetails: companyProfiles.tcsDetails,
  vatDetails: companyProfiles.vatDetails,
  exciseDetails: companyProfiles.exciseDetails,
  serviceTaxDetails: companyProfiles.serviceTaxDetails,
} as const;

export async function getPrimaryCompanyProfile() {
  const row = (await db.select(companyProfileIdSelect).from(companyProfiles).limit(1))[0];
  return row ?? null;
}

export function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
