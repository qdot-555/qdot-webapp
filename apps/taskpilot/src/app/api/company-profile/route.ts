import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { buildCompanyPanVerificationResetUpdate } from "@/lib/identity/company-pan";
import { isValidPan, normalizePan } from "@/lib/identity/setu-pan";
import { gstinMatchesPan } from "@/lib/identity/tax-ids";
import {
  CompanyIdentityVerificationDetails,
  CompanyIdentityVerificationSummary,
  CompanyPanVerificationDetails,
  CompanyPanVerificationSummary,
} from "@/lib/identity/types";

const SubsidiaryInfoSchema = z.object({
  name: z.string().min(1, "Subsidiary name is required"),
  businessType: z.string().optional(),
  website: z.string().url().optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

// Fields that are server-managed once GST identity is verified.  Clients may
// send them (e.g. stale form values) but the server always preserves its own
// authoritative values.
const LOCKED_FIELDS = ["companyName", "tradeName", "address", "gstNumber"] as const;

const panNumberSchema = z
  .string()
  .min(1, "PAN number is required")
  .max(10, "PAN must be 10 characters")
  .refine((val) => isValidPan(val), {
    message: "Invalid PAN format (e.g., ABCDE1234F)",
  });

const PatchSchema = z.object({
  companyName: z.string().max(200).optional().nullable(),
  logoUrl: z.string().url().max(500).optional().nullable().or(z.literal("")),
  tagline: z.string().max(500).optional().nullable(),
  tradeName: z.string().max(200).optional().nullable(),
  gstNumber: z.string().max(50).optional().nullable(),
  panNumber: panNumberSchema,
  panConsentGiven: z.enum(["true", "false"]).optional(),
  address: z.string().max(500).optional().nullable(),
  companyEmail: z.string().email().max(100).optional().nullable().or(z.literal("")),
  companyPhone: z.string().max(20).optional().nullable(),
  businessType: z.string().max(100).optional().nullable(),
  website: z.string().url().max(200).optional().nullable().or(z.literal("")),
  billingAddress: z.string().max(500).optional().nullable(),
  shippingAddress: z.string().max(500).optional().nullable(),
  subsidiaryInfo: z.array(SubsidiaryInfoSchema).optional().nullable(),
  isDefault: z.enum(["true", "false"]).optional(),
});

const companySelectFields = {
  id: companyProfiles.id,
  orgId: companyProfiles.orgId,
  companyName: companyProfiles.companyName,
  logoUrl: companyProfiles.logoUrl,
  tagline: companyProfiles.tagline,
  tradeName: companyProfiles.tradeName,
  gstNumber: companyProfiles.gstNumber,
  panNumber: companyProfiles.panNumber,
  address: companyProfiles.address,
  companyEmail: companyProfiles.companyEmail,
  companyPhone: companyProfiles.companyPhone,
  businessType: companyProfiles.businessType,
  website: companyProfiles.website,
  billingAddress: companyProfiles.billingAddress,
  shippingAddress: companyProfiles.shippingAddress,
  subsidiaryInfo: companyProfiles.subsidiaryInfo,
  isDefault: companyProfiles.isDefault,
  identityVerificationStatus: companyProfiles.identityVerificationStatus,
  identityVerificationProvider: companyProfiles.identityVerificationProvider,
  identityVerificationReference: companyProfiles.identityVerificationReference,
  identityVerifiedAt: companyProfiles.identityVerifiedAt,
  identityVerifiedName: companyProfiles.identityVerifiedName,
  identityVerifiedTradeName: companyProfiles.identityVerifiedTradeName,
  identityVerifiedAddress: companyProfiles.identityVerifiedAddress,
  identityVerifiedDocumentType: companyProfiles.identityVerifiedDocumentType,
  identityVerifiedMetadata: companyProfiles.identityVerifiedMetadata,
  panVerificationStatus: companyProfiles.panVerificationStatus,
  panVerificationProvider: companyProfiles.panVerificationProvider,
  panVerificationReference: companyProfiles.panVerificationReference,
  panVerifiedAt: companyProfiles.panVerifiedAt,
  panVerifiedName: companyProfiles.panVerifiedName,
  panVerifiedMetadata: companyProfiles.panVerifiedMetadata,
  panConsentGiven: companyProfiles.panConsentGiven,
  createdAt: companyProfiles.createdAt,
  updatedAt: companyProfiles.updatedAt,
};

type CompanyRow = {
  id: string;
  orgId: string | null;
  companyName: string | null;
  logoUrl: string | null;
  tagline: string | null;
  tradeName: string | null;
  gstNumber: string | null;
  panNumber: string | null;
  address: string | null;
  companyEmail: string | null;
  companyPhone: string | null;
  businessType: string | null;
  website: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  subsidiaryInfo: unknown;
  isDefault: string | null;
  identityVerificationStatus: string | null;
  identityVerificationProvider: string | null;
  identityVerificationReference: string | null;
  identityVerifiedAt: Date | null;
  identityVerifiedName: string | null;
  identityVerifiedTradeName: string | null;
  identityVerifiedAddress: string | null;
  identityVerifiedDocumentType: string | null;
  identityVerifiedMetadata: unknown;
  panVerificationStatus: string | null;
  panVerificationProvider: string | null;
  panVerificationReference: string | null;
  panVerifiedAt: Date | null;
  panVerifiedName: string | null;
  panVerifiedMetadata: unknown;
  panConsentGiven: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

function buildIdentitySummary(
  row: CompanyRow
): CompanyIdentityVerificationSummary {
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

function buildIdentityDetails(
  row: CompanyRow
): CompanyIdentityVerificationDetails {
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

function buildPanSummary(row: CompanyRow): CompanyPanVerificationSummary {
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

function buildPanDetails(row: CompanyRow): CompanyPanVerificationDetails {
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

function toCompanyProfileResponse(row: CompanyRow) {
  return {
    id: row.id,
    orgId: row.orgId ?? "",
    companyName: row.companyName ?? "",
    logoUrl: row.logoUrl ?? "",
    tagline: row.tagline ?? "",
    tradeName: row.tradeName ?? "",
    gstNumber: row.gstNumber ?? "",
    panNumber: row.panNumber ?? "",
    address: row.address ?? "",
    companyEmail: row.companyEmail ?? "",
    companyPhone: row.companyPhone ?? "",
    businessType: row.businessType ?? "",
    website: row.website ?? "",
    billingAddress: row.billingAddress ?? "",
    shippingAddress: row.shippingAddress ?? "",
    subsidiaryInfo: row.subsidiaryInfo ?? [],
    isDefault: row.isDefault ?? "false",
    identityVerification: buildIdentitySummary(row),
    identityVerificationDetails: buildIdentityDetails(row),
    panVerification: buildPanSummary(row),
    panVerificationDetails: buildPanDetails(row),
    panConsentGiven: row.panConsentGiven ?? "false",
    createdAt: row.createdAt ?? new Date(),
    updatedAt: row.updatedAt ?? new Date(),
  };
}

function emptyCompanyProfileResponse() {
  const emptySummary: CompanyIdentityVerificationSummary = {
    status: "unverified",
    provider: null,
    reference: null,
    verifiedAt: null,
    verifiedName: null,
    verifiedTradeName: null,
    verifiedAddress: null,
    verifiedDocumentType: null,
  };
  const emptyDetails: CompanyIdentityVerificationDetails = {
    tradeName: null,
    constitutionOfBusiness: null,
    taxPayerType: null,
    companyStatus: null,
    registrationDate: null,
    jurisdiction: null,
    principalAddress: null,
  };
  const emptyPanSummary: CompanyPanVerificationSummary = {
    status: "unverified",
    provider: null,
    reference: null,
    verifiedAt: null,
    verifiedName: null,
  };
  const emptyPanDetails: CompanyPanVerificationDetails = {
    firstName: null,
    middleName: null,
    lastName: null,
    category: null,
    aadhaarSeedingStatus: null,
  };
  return {
    id: "",
    orgId: "",
    companyName: "",
    logoUrl: "",
    tagline: "",
    tradeName: "",
    gstNumber: "",
    panNumber: "",
    address: "",
    companyEmail: "",
    companyPhone: "",
    businessType: "",
    website: "",
    billingAddress: "",
    shippingAddress: "",
    subsidiaryInfo: [],
    isDefault: "false",
    identityVerification: emptySummary,
    identityVerificationDetails: emptyDetails,
    panVerification: emptyPanSummary,
    panVerificationDetails: emptyPanDetails,
    panConsentGiven: "false",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function GET() {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  const orgId = ctx?.activeWorkspace?.orgId;
  if (!orgId) {
    return NextResponse.json(
      { ok: false, error: "Active organization workspace required" },
      { status: 400 }
    );
  }

  try {
    const row = (
      await db
        .select(companySelectFields)
        .from(companyProfiles)
        .where(eq(companyProfiles.orgId, orgId))
        .limit(1)
    )[0] as CompanyRow | undefined;

    const companyProfile = row
      ? toCompanyProfileResponse(row)
      : emptyCompanyProfileResponse();
    return NextResponse.json({ ok: true, companyProfile });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_PROFILE_LOAD);
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const ctx = await getUserContext();
  const orgId = ctx?.activeWorkspace?.orgId;
  if (!orgId) {
    return NextResponse.json(
      { ok: false, error: "Active organization workspace required" },
      { status: 400 }
    );
  }

  if (!canManageWorkspace(ctx.activeWorkspace.role)) {
    return NextResponse.json(
      { ok: false, error: "Admin access required" },
      { status: 403 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = PatchSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const data = parse.data;

  try {
    const existing = (
      await db
        .select(companySelectFields)
        .from(companyProfiles)
        .where(eq(companyProfiles.orgId, orgId))
        .limit(1)
    )[0] as CompanyRow | undefined;

    const isGstVerified = existing?.identityVerificationStatus === "verified";
    const isPanVerified = existing?.panVerificationStatus === "verified";

    const resolveLockedField = (
      clientValue: string | null | undefined,
      existingValue: string | null | undefined
    ): string | null => {
      if (isGstVerified) return (existingValue ?? null) as string | null;
      if (clientValue === undefined) return (existingValue ?? null) as string | null;
      if (clientValue === null || clientValue.trim().length === 0) return null;
      return clientValue;
    };

    const companyName =
      resolveLockedField(data.companyName, existing?.companyName) ??
      (existing ? existing.companyName ?? "" : "");

    if (!companyName || companyName.trim().length === 0) {
      return NextResponse.json(
        { ok: false, error: "Company name is required" },
        { status: 400 }
      );
    }

    const normalizedPan = normalizePan(data.panNumber);
    if (!isValidPan(normalizedPan)) {
      return NextResponse.json(
        { ok: false, error: "Invalid PAN format (e.g., ABCDE1234F)" },
        { status: 400 }
      );
    }

    const existingPan = existing?.panNumber
      ? normalizePan(existing.panNumber)
      : "";

    // When PAN is verified, lock panNumber to the stored value.
    const panNumber = isPanVerified ? existingPan || normalizedPan : normalizedPan;

    if (isPanVerified && existingPan && normalizedPan !== existingPan) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Verified PAN cannot be changed. Use Re-verify to update the company PAN.",
        },
        { status: 400 }
      );
    }

    const gstNumber = resolveLockedField(data.gstNumber, existing?.gstNumber);
    if (!gstinMatchesPan(gstNumber, panNumber)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "PAN does not match the PAN embedded in the GSTIN. Please correct one of them.",
        },
        { status: 400 }
      );
    }

    const panChanged =
      Boolean(existing) && existingPan.length > 0 && existingPan !== panNumber;
    const shouldResetPanVerification =
      panChanged && existing?.panVerificationStatus !== "unverified";

    const now = new Date();
    const updateData = {
      companyName: companyName,
      tradeName: resolveLockedField(data.tradeName, existing?.tradeName),
      gstNumber,
      address: resolveLockedField(data.address, existing?.address),
      logoUrl: data.logoUrl ?? null,
      tagline: data.tagline ?? null,
      panNumber,
      companyEmail: data.companyEmail ?? null,
      companyPhone: data.companyPhone ?? null,
      businessType: data.businessType ?? null,
      website: data.website ?? null,
      billingAddress: data.billingAddress ?? null,
      shippingAddress: data.shippingAddress ?? null,
      subsidiaryInfo: data.subsidiaryInfo ?? null,
      isDefault: data.isDefault ?? existing?.isDefault ?? "false",
      updatedAt: now,
      ...(data.panConsentGiven !== undefined
        ? { panConsentGiven: data.panConsentGiven }
        : {}),
      ...(shouldResetPanVerification
        ? buildCompanyPanVerificationResetUpdate()
        : {}),
    };

    // Suppress "unused constant" warning while still keeping the allowlist documented.
    void LOCKED_FIELDS;

    if (existing) {
      const updated = (
        await db
          .update(companyProfiles)
          .set(updateData)
          .where(eq(companyProfiles.id, existing.id))
          .returning(companySelectFields)
      )[0] as CompanyRow | undefined;

      return NextResponse.json({
        ok: true,
        companyProfile: updated ? toCompanyProfileResponse(updated) : null,
      });
    }

    const inserted = (
      await db
        .insert(companyProfiles)
        .values({
          orgId,
          companyName: updateData.companyName,
          tradeName: updateData.tradeName,
          gstNumber: updateData.gstNumber,
          address: updateData.address,
          logoUrl: updateData.logoUrl,
          tagline: updateData.tagline,
          panNumber: updateData.panNumber,
          companyEmail: updateData.companyEmail,
          companyPhone: updateData.companyPhone,
          businessType: updateData.businessType,
          website: updateData.website,
          billingAddress: updateData.billingAddress,
          shippingAddress: updateData.shippingAddress,
          subsidiaryInfo: updateData.subsidiaryInfo,
          isDefault: updateData.isDefault,
          panConsentGiven: data.panConsentGiven ?? "false",
          updatedAt: now,
          createdAt: now,
        })
        .returning(companySelectFields)
    )[0] as CompanyRow | undefined;

    return NextResponse.json({
      ok: true,
      companyProfile: inserted ? toCompanyProfileResponse(inserted) : null,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_PROFILE_UPDATE);
  }
}
