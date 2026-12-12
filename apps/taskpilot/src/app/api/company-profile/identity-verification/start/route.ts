import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";
import {
  buildCompanyIdentityVerificationFailureUpdate,
  buildCompanyIdentityVerificationPendingUpdate,
  buildCompanyIdentityVerificationUpdate,
} from "@/lib/identity/company";
import {
  SetuGstConfigError,
  SetuGstVerificationError,
  isValidGstin,
  normalizeGstin,
  verifyGstWithSetu,
} from "@/lib/identity/setu-gst";
import {
  CompanyIdentityVerificationDetails,
  CompanyIdentityVerificationSummary,
  IdentityVerificationProvider,
} from "@/lib/identity/types";
import { HTTP_STATUS } from "@/lib/constants";

const PROVIDER: IdentityVerificationProvider = "setu";

type CompanyRow = {
  id: string;
  companyName: string | null;
  tradeName: string | null;
  gstNumber: string | null;
  address: string | null;
  identityVerificationStatus: string | null;
  identityVerificationProvider: string | null;
  identityVerificationReference: string | null;
  identityVerifiedAt: Date | null;
  identityVerifiedName: string | null;
  identityVerifiedTradeName: string | null;
  identityVerifiedAddress: string | null;
  identityVerifiedDocumentType: string | null;
  identityVerifiedMetadata: unknown;
};

const companySelectFields = {
  id: companyProfiles.id,
  companyName: companyProfiles.companyName,
  tradeName: companyProfiles.tradeName,
  gstNumber: companyProfiles.gstNumber,
  address: companyProfiles.address,
  identityVerificationStatus: companyProfiles.identityVerificationStatus,
  identityVerificationProvider: companyProfiles.identityVerificationProvider,
  identityVerificationReference: companyProfiles.identityVerificationReference,
  identityVerifiedAt: companyProfiles.identityVerifiedAt,
  identityVerifiedName: companyProfiles.identityVerifiedName,
  identityVerifiedTradeName: companyProfiles.identityVerifiedTradeName,
  identityVerifiedAddress: companyProfiles.identityVerifiedAddress,
  identityVerifiedDocumentType: companyProfiles.identityVerifiedDocumentType,
  identityVerifiedMetadata: companyProfiles.identityVerifiedMetadata,
};

function buildSummary(row: CompanyRow): CompanyIdentityVerificationSummary {
  return {
    status:
      (row.identityVerificationStatus as CompanyIdentityVerificationSummary["status"]) ??
      "unverified",
    provider:
      (row.identityVerificationProvider as CompanyIdentityVerificationSummary["provider"]) ??
      null,
    reference: row.identityVerificationReference ?? null,
    verifiedAt:
      row.identityVerifiedAt instanceof Date
        ? row.identityVerifiedAt.toISOString()
        : null,
    verifiedName: row.identityVerifiedName ?? null,
    verifiedTradeName: row.identityVerifiedTradeName ?? null,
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

function buildDetails(row: CompanyRow): CompanyIdentityVerificationDetails {
  const metadata =
    row.identityVerifiedMetadata &&
    typeof row.identityVerifiedMetadata === "object"
      ? (row.identityVerifiedMetadata as Record<string, unknown>)
      : null;
  return {
    tradeName: readMetadataString(metadata, "tradeName"),
    constitutionOfBusiness: readMetadataString(metadata, "constitutionOfBusiness"),
    taxPayerType: readMetadataString(metadata, "taxPayerType"),
    companyStatus: readMetadataString(metadata, "companyStatus"),
    registrationDate: readMetadataString(metadata, "registrationDate"),
    jurisdiction:
      readMetadataString(metadata, "jurisdictionCentre") ??
      readMetadataString(metadata, "jurisdictionState"),
    principalAddress: readMetadataString(metadata, "principalAddress"),
  };
}

function buildResponseBody(row: CompanyRow | undefined) {
  return {
    identityVerification: row ? buildSummary(row) : null,
    identityVerificationDetails: row ? buildDetails(row) : null,
    companyName: row?.companyName ?? null,
    tradeName: row?.tradeName ?? null,
    address: row?.address ?? null,
    gstNumber: row?.gstNumber ?? null,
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

  let body: { gstin?: unknown } = {};
  try {
    const text = await req.text();
    body = text ? (JSON.parse(text) as { gstin?: unknown }) : {};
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
          "Please save your company profile before verifying your GSTIN.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  const rawGstin =
    typeof body.gstin === "string" && body.gstin.trim().length > 0
      ? body.gstin
      : existing.gstNumber ?? "";
  const gstin = rawGstin ? normalizeGstin(rawGstin) : "";
  if (!gstin || !isValidGstin(gstin)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Please enter a valid 15-character GSTIN before verifying.",
      },
      { status: HTTP_STATUS.BAD_REQUEST }
    );
  }

  try {
    await db
      .update(companyProfiles)
      .set(buildCompanyIdentityVerificationPendingUpdate(PROVIDER))
      .where(eq(companyProfiles.id, existing.id));

    const identity = await verifyGstWithSetu({ gstin });

    const updated = (
      await db
        .update(companyProfiles)
        .set(buildCompanyIdentityVerificationUpdate(identity))
        .where(eq(companyProfiles.id, existing.id))
        .returning(companySelectFields)
    )[0] as CompanyRow | undefined;

    return NextResponse.json({
      ok: true,
      ...buildResponseBody(updated),
    });
  } catch (error) {
    if (error instanceof SetuGstConfigError) {
      const message = "GST verification service is not configured.";
      await db
        .update(companyProfiles)
        .set(
          buildCompanyIdentityVerificationFailureUpdate(PROVIDER, message)
        )
        .where(eq(companyProfiles.id, existing.id));

      return NextResponse.json(
        { ok: false, error: message },
        { status: HTTP_STATUS.INTERNAL_SERVER_ERROR }
      );
    }

    console.error("[company-gst-verification] provider request failed:", error);
    const message = "GST verification failed. Check the details and try again.";

    const failed = (
      await db
        .update(companyProfiles)
        .set(buildCompanyIdentityVerificationFailureUpdate(PROVIDER, message))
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
