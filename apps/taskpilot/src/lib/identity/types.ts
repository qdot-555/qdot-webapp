export const identityVerificationStatuses = [
  "unverified",
  "pending",
  "verified",
  "failed",
] as const;

export type IdentityVerificationStatus =
  (typeof identityVerificationStatuses)[number];

export type IdentityVerificationProvider = "setu";

export type IdentityVerificationSummary = {
  status: IdentityVerificationStatus;
  provider: IdentityVerificationProvider | null;
  reference: string | null;
  verifiedAt: string | null;
  verifiedName: string | null;
  verifiedDob: string | null;
  verifiedGender: string | null;
  verifiedAddress: string | null;
  verifiedDocumentType: string | null;
};

/**
 * PAN-specific identity details derived from the Setu verification response
 * (stored in profiles.identity_verified_metadata).
 */
export type IdentityVerificationDetails = {
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  category: string | null;
  aadhaarSeedingStatus: string | null;
};

export type VerifiedIdentity = {
  provider: IdentityVerificationProvider;
  reference: string | null;
  verifiedName: string | null;
  verifiedDob: string | null;
  verifiedGender: string | null;
  verifiedAddress: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pinCode: string | null;
  pan: string | null;
  documentType: string | null;
  metadata: Record<string, unknown> | null;
};

/**
 * Summary of an organization/company identity verification (GSTIN via Setu)
 * as it is exposed on company-profile API responses.
 */
export type CompanyIdentityVerificationSummary = {
  status: IdentityVerificationStatus;
  provider: IdentityVerificationProvider | null;
  reference: string | null;
  verifiedAt: string | null;
  verifiedName: string | null;
  verifiedTradeName: string | null;
  verifiedAddress: string | null;
  verifiedDocumentType: string | null;
};

/**
 * GST-specific details derived from the Setu GST verification response
 * (stored in company_profiles.identity_verified_metadata).
 */
export type CompanyIdentityVerificationDetails = {
  tradeName: string | null;
  constitutionOfBusiness: string | null;
  taxPayerType: string | null;
  companyStatus: string | null;
  registrationDate: string | null;
  jurisdiction: string | null;
  principalAddress: string | null;
};

/**
 * Provider-agnostic representation of a successfully verified company identity.
 * Produced by Setu GST verification and consumed by the company_profiles update builder.
 */
export type VerifiedCompanyIdentity = {
  provider: IdentityVerificationProvider;
  reference: string | null;
  verifiedName: string | null;
  verifiedTradeName: string | null;
  verifiedAddress: string | null;
  gstin: string | null;
  documentType: string | null;
  metadata: Record<string, unknown> | null;
};

/**
 * Summary of company PAN verification (separate from GST identity_verification_*).
 */
export type CompanyPanVerificationSummary = {
  status: IdentityVerificationStatus;
  provider: IdentityVerificationProvider | null;
  reference: string | null;
  verifiedAt: string | null;
  verifiedName: string | null;
};

/**
 * PAN-specific details derived from Setu (stored in pan_verified_metadata).
 */
export type CompanyPanVerificationDetails = {
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  category: string | null;
  aadhaarSeedingStatus: string | null;
};
