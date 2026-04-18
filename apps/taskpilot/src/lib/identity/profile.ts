import {
  IdentityVerificationProvider,
  VerifiedIdentity,
} from "@/lib/identity/types";

export function buildIdentityVerificationUpdate(
  identity: VerifiedIdentity
): Record<string, unknown> {
  return {
    identityVerificationStatus: "verified",
    identityVerificationProvider: identity.provider,
    identityVerificationReference: identity.reference,
    identityVerifiedAt: new Date(),
    identityVerifiedName: identity.verifiedName,
    identityVerifiedDob: identity.verifiedDob,
    identityVerifiedGender: identity.verifiedGender,
    identityVerifiedAddress: identity.verifiedAddress,
    identityVerifiedDocumentType: identity.documentType,
    identityVerifiedMetadata: identity.metadata,
    displayName: identity.verifiedName ?? undefined,
    pan: identity.pan ?? undefined,
    updatedAt: new Date(),
  };
}

export function buildIdentityVerificationFailureUpdate(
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

export function buildIdentityVerificationPendingUpdate(
  provider: IdentityVerificationProvider
): Record<string, unknown> {
  return {
    identityVerificationStatus: "pending",
    identityVerificationProvider: provider,
    updatedAt: new Date(),
  };
}
