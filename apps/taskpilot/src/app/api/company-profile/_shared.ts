/**
 * Shared helpers for company-profile API routes.
 */

import { db } from "@/data/store";
import { companyProfiles, organizations } from "@/db/schema";
import { eq } from "drizzle-orm";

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

export async function getPrimaryCompanyProfile(orgId: string) {
  if (!orgId) return null;
  const row = (
    await db
      .select(companyProfileIdSelect)
      .from(companyProfiles)
      .where(eq(companyProfiles.orgId, orgId))
      .limit(1)
  )[0];
  return row ?? null;
}

export async function getOrCreatePrimaryCompanyProfile(orgId: string) {
  if (!orgId) return null;
  let row = await getPrimaryCompanyProfile(orgId);
  if (row) return row;

  const orgRow = (
    await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1)
  )[0];

  const defaultName = orgRow?.name?.trim() || "My Company";
  const now = new Date();

  await db
    .insert(companyProfiles)
    .values({
      orgId,
      companyName: defaultName,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  row = await getPrimaryCompanyProfile(orgId);
  return row ?? null;
}

export function emptyToNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
