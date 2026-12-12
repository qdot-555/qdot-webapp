import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";
import {
  buildCompanyPanVerificationFailureUpdate,
  buildCompanyPanVerificationPendingUpdate,
  buildCompanyPanVerificationUpdate,
} from "@/lib/identity/company-pan";
import {
  SetuPanConfigError,
  SetuPanVerificationError,
  isValidPan,
  normalizePan,
  verifyPanWithSetu,
} from "@/lib/identity/setu-pan";
import {
  CompanyPanVerificationDetails,
  CompanyPanVerificationSummary,
  IdentityVerificationProvider,
} from "@/lib/identity/types";
import { HTTP_STATUS } from "@/lib/constants";

const PROVIDER: IdentityVerificationProvider = "setu";

type CompanyRow = {
  id: string;
  companyName: string | null;
  panNumber: string | null;
  panConsentGiven: string | null;
  identityVerificationStatus: string | null;
  panVerificationStatus: string | null;
  panVerificationProvider: string | null;
  panVerificationReference: string | null;
  panVerifiedAt: Date | null;
  panVerifiedName: string | null;
  panVerifiedMetadata: unknown;
};

const companySelectFields = {
  id: companyProfiles.id,
  companyName: companyProfiles.companyName,
  panNumber: companyProfiles.panNumber,
  panConsentGiven: companyProfiles.panConsentGiven,
  identityVerificationStatus: companyProfiles.identityVerificationStatus,
  panVerificationStatus: companyProfiles.panVerificationStatus,
  panVerificationProvider: companyProfiles.panVerificationProvider,
  panVerificationReference: companyProfiles.panVerificationReference,
  panVerifiedAt: companyProfiles.panVerifiedAt,
  panVerifiedName: companyProfiles.panVerifiedName,
  panVerifiedMetadata: companyProfiles.panVerifiedMetadata,
};

function buildSummary(row: CompanyRow): CompanyPanVerificationSummary {
  return {
    status:
      (row.panVerificationStatus as CompanyPanVerificationSummary["status"]) ??
      "unverified",
    provider:
      (row.panVerificationProvider as CompanyPanVerificationSummary["provider"]) ??
      null,
    reference: row.panVerificationReference ?? null,
    verifiedAt:
      row.panVerifiedAt instanceof Date
        ? row.panVerifiedAt.toISOString()
        : null,
    verifiedName: row.panVerifiedName ?? null,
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

function buildDetails(row: CompanyRow): CompanyPanVerificationDetails {
  const metadata =
    row.panVerifiedMetadata && typeof row.panVerifiedMetadata === "object"
      ? (row.panVerifiedMetadata as Record<string, unknown>)
      : null;
  return {
    firstName: readMetadataString(metadata, "firstName"),
    middleName: readMetadataString(metadata, "middleName"),
    lastName: readMetadataString(metadata, "lastName"),
    category: readMetadataString(metadata, "category"),
    aadhaarSeedingStatus: readMetadataString(metadata, "aadhaarSeedingStatus"),
  };
}

function buildResponseBody(row: CompanyRow | undefined) {
  return {
    panVerification: row ? buildSummary(row) : null,
    panVerificationDetails: row ? buildDetails(row) : null,
    panNumber: row?.panNumber ?? null,
    companyName: row?.companyName ?? null,
    panConsentGiven: row?.panConsentGiven ?? null,
  };
}

export async function POST(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: HTTP_STATUS.UNAUTHORIZED }
    );
  }

  const ctx = await getUserContext();
  const orgId = ctx?.activeWorkspace?.orgId;
  if (!orgId) {
    return NextResponse.json(
      { ok: false, error: "Active organization workspace required" },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  if (!canManageWorkspace(ctx.activeWorkspace.role)) {
    return NextResponse.json(
      { ok: false, error: "Admin access required" },
      { status: HTTP_STATUS.FORBIDDEN }
    );
  }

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
      .select(companySelectFields)
      .from(companyProfiles)
      .where(eq(companyProfiles.orgId, orgId))
      .limit(1)
  )[0] as CompanyRow | undefined;

  if (!existing) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Please save your company profile before verifying your PAN.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  const rawPan =
    typeof body.pan === "string" && body.pan.trim().length > 0
      ? body.pan
      : existing.panNumber ?? "";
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
  const hasConsent =
    consentFromBody || existing.panConsentGiven === "true";
  if (!hasConsent) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Please accept the consent checkbox before verifying your company PAN.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  try {
    await db
      .update(companyProfiles)
      .set(buildCompanyPanVerificationPendingUpdate(PROVIDER))
      .where(eq(companyProfiles.id, existing.id));

    const identity = await verifyPanWithSetu({ pan, consent: "Y" });

    const updated = (
      await db
        .update(companyProfiles)
        .set(
          buildCompanyPanVerificationUpdate(identity, {
            companyName: existing.companyName,
            gstIdentityStatus: existing.identityVerificationStatus,
          })
        )
        .where(eq(companyProfiles.id, existing.id))
        .returning(companySelectFields)
    )[0] as CompanyRow | undefined;

    return NextResponse.json({
      ok: true,
      ...buildResponseBody(updated),
    });
  } catch (error) {
    if (error instanceof SetuPanConfigError) {
      const message = "PAN verification service is not configured.";
      await db
        .update(companyProfiles)
        .set(buildCompanyPanVerificationFailureUpdate(PROVIDER, message))
        .where(eq(companyProfiles.id, existing.id));

      return NextResponse.json(
        { ok: false, error: message },
        { status: HTTP_STATUS.INTERNAL_SERVER_ERROR }
      );
    }

    console.error("[company-pan-verification] provider request failed:", error);
    const message = "PAN verification failed. Check the details and try again.";

    const failed = (
      await db
        .update(companyProfiles)
        .set(buildCompanyPanVerificationFailureUpdate(PROVIDER, message))
        .where(eq(companyProfiles.id, existing.id))
        .returning(companySelectFields)
    )[0] as CompanyRow | undefined;

    return NextResponse.json(
      {
        ok: false,
        error: message,
        ...buildResponseBody(failed),
      },
      { status: HTTP_STATUS.UNPROCESSABLE_ENTITY }
    );
  }
}
