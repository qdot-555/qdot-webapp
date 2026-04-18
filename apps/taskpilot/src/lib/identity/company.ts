import {
  IdentityVerificationProvider,
  VerifiedCompanyIdentity,
} from "@/lib/identity/types";

/**
 * Builds a drizzle `.set()` payload that marks the company profile as
 * verified and locks the auto-filled fields (companyName, tradeName,
 * address, gstNumber) to the verified values from Setu.
 */
export function buildCompanyIdentityVerificationUpdate(
  identity: VerifiedCompanyIdentity
): Record<string, unknown> {
  return {
    identityVerificationStatus: "verified",
    identityVerificationProvider: identity.provider,
    identityVerificationReference: identity.reference,
    identityVerifiedAt: new Date(),
    identityVerifiedName: identity.verifiedName,
    identityVerifiedTradeName: identity.verifiedTradeName,
    identityVerifiedAddress: identity.verifiedAddress,
    identityVerifiedDocumentType: identity.documentType,
    identityVerifiedMetadata: identity.metadata,
    companyName: identity.verifiedName ?? undefined,
    tradeName: identity.verifiedTradeName ?? undefined,
    address: identity.verifiedAddress ?? undefined,
    gstNumber: identity.gstin ?? undefined,
    updatedAt: new Date(),
  };
}

export function buildCompanyIdentityVerificationFailureUpdate(
  provider: IdentityVerificationProvider,
  message: string
): Record<string, unknown> {
  return {
    identityVerificationStatus: "failed",
    identityVerificationProvider: provider,
    identityVerifiedMetadata: {
      failureReason: message,
    },
    updatedAt: new Date(),
  };
}

export function buildCompanyIdentityVerificationPendingUpdate(
  provider: IdentityVerificationProvider
): Record<string, unknown> {
  return {
    identityVerificationStatus: "pending",
    identityVerificationProvider: provider,
    updatedAt: new Date(),
  };
}
