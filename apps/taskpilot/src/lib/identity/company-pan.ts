import {
  IdentityVerificationProvider,
  VerifiedIdentity,
} from "@/lib/identity/types";

export type CompanyPanVerificationContext = {
  /** Current company name (may be empty). */
  companyName: string | null | undefined;
  /** GST identity track status — when verified, do not soft-fill companyName. */
  gstIdentityStatus: string | null | undefined;
};

/**
 * Builds a drizzle `.set()` payload that marks the company PAN as verified.
 * Soft-fills companyName from the verified PAN name only when the name is
 * empty and GST identity is not already verified.
 */
export function buildCompanyPanVerificationUpdate(
  identity: VerifiedIdentity,
  context: CompanyPanVerificationContext = {
    companyName: null,
    gstIdentityStatus: null,
  }
): Record<string, unknown> {
  const existingName =
    typeof context.companyName === "string" ? context.companyName.trim() : "";
  const gstVerified = context.gstIdentityStatus === "verified";
  const softFillName =
    !gstVerified &&
    existingName.length === 0 &&
    Boolean(identity.verifiedName?.trim());

  return {
    panVerificationStatus: "verified",
    panVerificationProvider: identity.provider,
    panVerificationReference: identity.reference,
    panVerifiedAt: new Date(),
    panVerifiedName: identity.verifiedName,
    panVerifiedMetadata: identity.metadata,
    panNumber: identity.pan ?? undefined,
    panConsentGiven: "true",
    ...(softFillName ? { companyName: identity.verifiedName } : {}),
    updatedAt: new Date(),
  };
}

export function buildCompanyPanVerificationFailureUpdate(
  provider: IdentityVerificationProvider,
  message: string
): Record<string, unknown> {
  return {
    panVerificationStatus: "failed",
    panVerificationProvider: provider,
    panVerifiedMetadata: {
      failureReason: message,
    },
    updatedAt: new Date(),
  };
}

export function buildCompanyPanVerificationPendingUpdate(
  provider: IdentityVerificationProvider
): Record<string, unknown> {
  return {
    panVerificationStatus: "pending",
    panVerificationProvider: provider,
    updatedAt: new Date(),
  };
}

/** Clears PAN verification when the stored PAN value changes. */
export function buildCompanyPanVerificationResetUpdate(): Record<string, unknown> {
  return {
    panVerificationStatus: "unverified",
    panVerificationProvider: null,
    panVerificationReference: null,
    panVerifiedAt: null,
    panVerifiedName: null,
    panVerifiedMetadata: null,
    updatedAt: new Date(),
  };
}
