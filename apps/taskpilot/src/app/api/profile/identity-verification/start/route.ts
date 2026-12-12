import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import {
  buildIdentityVerificationFailureUpdate,
  buildIdentityVerificationPendingUpdate,
  buildIdentityVerificationUpdate,
} from "@/lib/identity/profile";
import {
  SetuPanConfigError,
  SetuPanVerificationError,
  isValidPan,
  normalizePan,
  verifyPanWithSetu,
} from "@/lib/identity/setu-pan";
import {
  IdentityVerificationDetails,
  IdentityVerificationProvider,
  IdentityVerificationSummary,
} from "@/lib/identity/types";
import { HTTP_STATUS } from "@/lib/constants";

const PROVIDER: IdentityVerificationProvider = "setu";

type ProfileRow = {
  pan: string | null;
  consentGiven: string | null;
  displayName: string | null;
  identityVerificationStatus: string | null;
  identityVerificationProvider: string | null;
  identityVerificationReference: string | null;
  identityVerifiedAt: Date | null;
  identityVerifiedName: string | null;
  identityVerifiedDob: string | null;
  identityVerifiedGender: string | null;
  identityVerifiedAddress: string | null;
  identityVerifiedDocumentType: string | null;
  identityVerifiedMetadata: unknown;
};

function buildSummary(row: ProfileRow): IdentityVerificationSummary {
  return {
    status:
      (row.identityVerificationStatus as IdentityVerificationSummary["status"]) ??
      "unverified",
    provider:
      (row.identityVerificationProvider as IdentityVerificationSummary["provider"]) ??
      null,
    reference: row.identityVerificationReference ?? null,
    verifiedAt:
      row.identityVerifiedAt instanceof Date
        ? row.identityVerifiedAt.toISOString()
        : null,
    verifiedName: row.identityVerifiedName ?? null,
    verifiedDob: row.identityVerifiedDob ?? null,
    verifiedGender: row.identityVerifiedGender ?? null,
    verifiedAddress: row.identityVerifiedAddress ?? null,
    verifiedDocumentType: row.identityVerifiedDocumentType ?? null,
  };
}

function readMetadataString(
  metadata: Record<string, unknown> | null,
  key: string
): string | null {
  if (!metadata) return null;
  const value = metadata[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function buildDetails(row: ProfileRow): IdentityVerificationDetails {
  const metadata =
    row.identityVerifiedMetadata &&
    typeof row.identityVerifiedMetadata === "object"
      ? (row.identityVerifiedMetadata as Record<string, unknown>)
      : null;
  return {
    firstName: readMetadataString(metadata, "firstName"),
    middleName: readMetadataString(metadata, "middleName"),
    lastName: readMetadataString(metadata, "lastName"),
    category: readMetadataString(metadata, "category"),
    aadhaarSeedingStatus: readMetadataString(metadata, "aadhaarSeedingStatus"),
  };
}

const profileSelectFields = {
  pan: profiles.pan,
  consentGiven: profiles.consentGiven,
  displayName: profiles.displayName,
  identityVerificationStatus: profiles.identityVerificationStatus,
  identityVerificationProvider: profiles.identityVerificationProvider,
  identityVerificationReference: profiles.identityVerificationReference,
  identityVerifiedAt: profiles.identityVerifiedAt,
  identityVerifiedName: profiles.identityVerifiedName,
  identityVerifiedDob: profiles.identityVerifiedDob,
  identityVerifiedGender: profiles.identityVerifiedGender,
  identityVerifiedAddress: profiles.identityVerifiedAddress,
  identityVerifiedDocumentType: profiles.identityVerifiedDocumentType,
  identityVerifiedMetadata: profiles.identityVerifiedMetadata,
};

export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: HTTP_STATUS.UNAUTHORIZED }
    );
  }

  const normalizedEmail = user.email.toLowerCase().trim();

  let body: { pan?: unknown; consent?: unknown } = {};
  try {
    const text = await req.text();
    body = text
      ? (JSON.parse(text) as { pan?: unknown; consent?: unknown })
      : {};
  } catch {
    body = {};
  }

  const existing = (
    await db
      .select(profileSelectFields)
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1)
  )[0] as ProfileRow | undefined;

  if (!existing) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Please complete and save your profile before verifying your PAN.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  const rawPan =
    typeof body.pan === "string" && body.pan.trim().length > 0
      ? body.pan
      : existing.pan ?? "";
  const pan = rawPan ? normalizePan(rawPan) : "";
  if (!pan || !isValidPan(pan)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Please enter a valid PAN before verifying.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  const consentFromBody =
    body.consent === true || body.consent === "Y" || body.consent === "true";
  const hasConsent = consentFromBody || existing.consentGiven === "true";
  if (!hasConsent) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Please accept the consent checkbox before verifying your PAN.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  try {
    await db
      .update(profiles)
      .set(buildIdentityVerificationPendingUpdate(PROVIDER))
      .where(eq(profiles.email, normalizedEmail));

    const identity = await verifyPanWithSetu({ pan, consent: "Y" });

    const updated = (
      await db
        .update(profiles)
        .set(buildIdentityVerificationUpdate(identity))
        .where(eq(profiles.email, normalizedEmail))
        .returning(profileSelectFields)
    )[0] as ProfileRow | undefined;

    return NextResponse.json({
      ok: true,
      identityVerification: updated ? buildSummary(updated) : null,
      identityVerificationDetails: updated ? buildDetails(updated) : null,
      displayName: updated?.displayName ?? null,
    });
  } catch (error) {
    if (error instanceof SetuPanConfigError) {
      const message = "PAN verification service is not configured.";
      await db
        .update(profiles)
        .set(buildIdentityVerificationFailureUpdate(PROVIDER, message))
        .where(eq(profiles.email, normalizedEmail));

      return NextResponse.json(
        { ok: false, error: message },
        { status: HTTP_STATUS.INTERNAL_SERVER_ERROR }
      );
    }

    console.error("[profile-pan-verification] provider request failed:", error);
    const message = "PAN verification failed. Check the details and try again.";

    const failed = (
      await db
        .update(profiles)
        .set(buildIdentityVerificationFailureUpdate(PROVIDER, message))
        .where(eq(profiles.email, normalizedEmail))
        .returning(profileSelectFields)
    )[0] as ProfileRow | undefined;

    return NextResponse.json(
      {
        ok: false,
        error: message,
        identityVerification: failed ? buildSummary(failed) : null,
        identityVerificationDetails: failed ? buildDetails(failed) : null,
        displayName: failed?.displayName ?? null,
      },
      { status: HTTP_STATUS.UNPROCESSABLE_ENTITY }
    );
  }
}
