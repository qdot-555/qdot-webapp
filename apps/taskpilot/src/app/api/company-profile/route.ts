import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import {
  CompanyIdentityVerificationDetails,
  CompanyIdentityVerificationSummary,
} from "@/lib/identity/types";

const SubsidiaryInfoSchema = z.object({
  name: z.string().min(1, "Subsidiary name is required"),
  businessType: z.string().optional(),
  website: z.string().url().optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

// NOTE: branchInfo has been deprecated in favor of the branches table
// Branch offices are now managed through /api/organizations/[orgId]/offices

// Fields that are server-managed once identity is verified.  Clients may send
// them (e.g. stale form values) but the server always preserves its own
// authoritative values.
const LOCKED_FIELDS = ["companyName", "tradeName", "address", "gstNumber"] as const;

const PatchSchema = z.object({
  companyName: z.string().max(200).optional().nullable(),
  logoUrl: z.string().url().max(500).optional().nullable().or(z.literal("")),
  tagline: z.string().max(500).optional().nullable(),
  tradeName: z.string().max(200).optional().nullable(),
  gstNumber: z.string().max(50).optional().nullable(),
  panNumber: z.string().max(20).optional().nullable(),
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
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function GET() {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const row = (
      await db.select(companySelectFields).from(companyProfiles).limit(1)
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

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = PatchSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.message }, { status: 400 });
  }

  const data = parse.data;

  try {
    const existing = (
      await db.select(companySelectFields).from(companyProfiles).limit(1)
    )[0] as CompanyRow | undefined;

    const isVerified = existing?.identityVerificationStatus === "verified";

    const resolveLockedField = (
      clientValue: string | null | undefined,
      existingValue: string | null | undefined
    ): string | null => {
      if (isVerified) return (existingValue ?? null) as string | null;
      if (clientValue === undefined) return (existingValue ?? null) as string | null;
      if (clientValue === null || clientValue.trim().length === 0) return null;
      return clientValue;
    };

    const companyName =
      resolveLockedField(data.companyName, existing?.companyName) ??
      (existing ? existing.companyName ?? "" : "");

    if (!existing && (!companyName || companyName.trim().length === 0)) {
      return NextResponse.json(
        { ok: false, error: "Company name is required" },
        { status: 400 }
      );
    }

    const now = new Date();
    const updateData = {
      companyName: companyName,
      tradeName: resolveLockedField(data.tradeName, existing?.tradeName),
      gstNumber: resolveLockedField(data.gstNumber, existing?.gstNumber),
      address: resolveLockedField(data.address, existing?.address),
      logoUrl: data.logoUrl ?? null,
      tagline: data.tagline ?? null,
      panNumber: data.panNumber ?? null,
      companyEmail: data.companyEmail ?? null,
      companyPhone: data.companyPhone ?? null,
      businessType: data.businessType ?? null,
      website: data.website ?? null,
      billingAddress: data.billingAddress ?? null,
      shippingAddress: data.shippingAddress ?? null,
      subsidiaryInfo: data.subsidiaryInfo ?? null,
      isDefault: data.isDefault ?? existing?.isDefault ?? "false",
      updatedAt: now,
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
          orgId: "00000000-0000-0000-0000-000000000000",
          ...updateData,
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
