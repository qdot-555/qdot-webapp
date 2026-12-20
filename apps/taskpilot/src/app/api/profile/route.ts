import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { handleApiError, isUniqueViolation } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import {
  IdentityVerificationDetails,
  IdentityVerificationSummary,
} from "@/lib/identity/types";
import { toCanonicalPhoneOrNull, phoneForDisplay } from "@/lib/auth/profile-lookup";
import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import { profileSearchFields } from "@/lib/search/search-fields";
import type { AppUser } from "@/lib/auth";

const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const PatchSchema = z.object({
  displayName: z.string().max(100).optional().nullable(),
  jobTitle: z.string().max(100).optional().nullable(),
  department: z.string().max(100).optional().nullable(),
  phoneNumber: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
  pinCode: z.string().max(20).optional().nullable(),
  pan: z.string()
    .max(10)
    .refine((val) => !val || val === "" || panRegex.test(val.toUpperCase()), {
      message: "Invalid PAN format",
    })
    .optional()
    .nullable(),
  consentGiven: z.enum(["true", "false"]).optional(),
  bio: z.string().max(500).optional().nullable(),
  avatarUrl: z.string().url().max(2048).optional().nullable().or(z.literal("")),
  bannerUrl: z.string().url().max(2048).optional().nullable().or(z.literal("")),
  // Bank Details
  bankAccountNumber: z.string().max(20).optional().nullable().or(z.literal("")),
  ifscCode: z.string()
    .max(11)
    .refine((val) => !val || val === "" || ifscRegex.test(val.toUpperCase()), {
      message: "Invalid IFSC format",
    })
    .optional()
    .nullable()
    .or(z.literal("")),
  accountType: z.enum(["savings", "current", "salary"]).optional().nullable(),
  accountHolderType: z.enum(["primary", "joint"]).optional().nullable(),
});

const profileSelectFields = {
  id: profiles.id,
  userId: profiles.userId,
  email: profiles.email,
  displayName: profiles.displayName,
  jobTitle: profiles.jobTitle,
  department: profiles.department,
  phoneNumber: profiles.phoneNumber,
  address: profiles.address,
  city: profiles.city,
  state: profiles.state,
  country: profiles.country,
  pinCode: profiles.pinCode,
  pan: profiles.pan,
  consentGiven: profiles.consentGiven,
  bio: profiles.bio,
  avatarUrl: profiles.avatarUrl,
  bannerUrl: profiles.bannerUrl,
  bankAccountNumber: profiles.bankAccountNumber,
  ifscCode: profiles.ifscCode,
  accountType: profiles.accountType,
  accountHolderType: profiles.accountHolderType,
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
  createdAt: profiles.createdAt,
  updatedAt: profiles.updatedAt,
};

function buildIdentityVerificationSummary(
  row?: Record<string, unknown> | null
): IdentityVerificationSummary {
  return {
    status:
      (row?.identityVerificationStatus as IdentityVerificationSummary["status"]) ??
      "unverified",
    provider:
      (row?.identityVerificationProvider as IdentityVerificationSummary["provider"]) ??
      null,
    reference:
      (row?.identityVerificationReference as string | null | undefined) ?? null,
    verifiedAt:
      row?.identityVerifiedAt instanceof Date
        ? row.identityVerifiedAt.toISOString()
        : null,
    verifiedName: (row?.identityVerifiedName as string | null | undefined) ?? null,
    verifiedDob: (row?.identityVerifiedDob as string | null | undefined) ?? null,
    verifiedGender:
      (row?.identityVerifiedGender as string | null | undefined) ?? null,
    verifiedAddress:
      (row?.identityVerifiedAddress as string | null | undefined) ?? null,
    verifiedDocumentType:
      (row?.identityVerifiedDocumentType as string | null | undefined) ?? null,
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

function buildIdentityVerificationDetails(
  row?: Record<string, unknown> | null
): IdentityVerificationDetails {
  const rawMetadata = row?.identityVerifiedMetadata;
  const metadata =
    rawMetadata && typeof rawMetadata === "object"
      ? (rawMetadata as Record<string, unknown>)
      : null;

  return {
    firstName: readMetadataString(metadata, "firstName"),
    middleName: readMetadataString(metadata, "middleName"),
    lastName: readMetadataString(metadata, "lastName"),
    category: readMetadataString(metadata, "category"),
    aadhaarSeedingStatus: readMetadataString(metadata, "aadhaarSeedingStatus"),
  };
}

async function loadProfileRow(user: AppUser) {
  const normalizedEmail = user.email.toLowerCase().trim();

  const byUserId = await db
    .select(profileSelectFields)
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1);

  if (byUserId[0]) return byUserId[0];

  return (
    await db
      .select(profileSelectFields)
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1)
  )[0];
}

function buildProfileResponse(
  row: Record<string, unknown> | undefined,
  userEmail: string
) {
  const storedPhone = (row?.phoneNumber as string | null | undefined) ?? "";
  return {
    email: (row?.email as string | undefined) ?? userEmail,
    displayName: (row?.displayName as string | null | undefined) ?? "",
    jobTitle: (row?.jobTitle as string | null | undefined) ?? "",
    department: (row?.department as string | null | undefined) ?? "",
    phoneNumber: phoneForDisplay(storedPhone) || storedPhone,
    address: (row?.address as string | null | undefined) ?? "",
    city: (row?.city as string | null | undefined) ?? "",
    state: (row?.state as string | null | undefined) ?? "",
    country: (row?.country as string | null | undefined) ?? "",
    pinCode: (row?.pinCode as string | null | undefined) ?? "",
    pan: (row?.pan as string | null | undefined) ?? "",
    consentGiven:
      (row?.consentGiven as string | null | undefined) ?? "false",
    bio: (row?.bio as string | null | undefined) ?? "",
    avatarUrl: (row?.avatarUrl as string | null | undefined) ?? "",
    bannerUrl: (row?.bannerUrl as string | null | undefined) ?? "",
    bankAccountNumber:
      (row?.bankAccountNumber as string | null | undefined) ?? "",
    ifscCode: (row?.ifscCode as string | null | undefined) ?? "",
    accountType:
      (row?.accountType as "savings" | "current" | "salary" | null | undefined) ??
      null,
    accountHolderType:
      (row?.accountHolderType as "primary" | "joint" | null | undefined) ?? null,
    identityVerification: buildIdentityVerificationSummary(row),
    identityVerificationDetails: buildIdentityVerificationDetails(row),
    createdAt:
      row?.createdAt instanceof Date ? row.createdAt.toISOString() : new Date().toISOString(),
    updatedAt:
      row?.updatedAt instanceof Date ? row.updatedAt.toISOString() : new Date().toISOString(),
  };
}

export async function GET() {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const row = await loadProfileRow(user);
    const profile = buildProfileResponse(row, user.email);
    return NextResponse.json({ ok: true, profile });
  } catch (e) {
    return handleApiError(e, API_ERRORS.PROFILE_LOAD);
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const normalizedEmail = user.email.toLowerCase().trim();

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

  const {
    displayName, jobTitle, department, phoneNumber, address, city, state, country, pinCode, pan, consentGiven, bio, avatarUrl, bannerUrl,
    bankAccountNumber, ifscCode, accountType, accountHolderType
  } = parse.data;

  try {
    const existing = await loadProfileRow(user);

    const now = new Date();

    // Display Name is derived from PAN verification and never sent from the
    // client. Preserve the existing verified value; fall back to the first
    // part of the email for brand-new profiles so the NOT NULL constraint is
    // satisfied without forcing the user to enter anything manually.
    const nextDisplayName =
      (displayName && displayName.trim().length > 0
        ? displayName.trim()
        : null) ??
      (existing?.displayName as string | null | undefined) ??
      normalizedEmail.split("@")[0];

    const canonicalPhone = toCanonicalPhoneOrNull(phoneNumber);
    const normalizedPan = pan ? pan.toUpperCase() : null;

    const updateData = {
      displayName: nextDisplayName,
      jobTitle: jobTitle ?? null,
      department: department ?? null,
      phoneNumber: canonicalPhone,
      address: address ?? null,
      city: city ?? null,
      state: state ?? null,
      country: country ?? null,
      pinCode: pinCode ?? null,
      pan: normalizedPan,
      consentGiven: consentGiven ?? "false",
      bio: bio ?? null,
      // Media URLs are managed by /api/profile/media; preserve when omitted from PATCH.
      avatarUrl:
        avatarUrl !== undefined
          ? avatarUrl || null
          : ((existing?.avatarUrl as string | null | undefined) ?? null),
      bannerUrl:
        bannerUrl !== undefined
          ? bannerUrl || null
          : ((existing?.bannerUrl as string | null | undefined) ?? null),
      bankAccountNumber: bankAccountNumber ?? null,
      ifscCode: ifscCode ? ifscCode.toUpperCase() : null,
      accountType: accountType ?? null,
      accountHolderType: accountHolderType ?? null,
      updatedAt: now,
      ...profileSearchFields({
        phoneNumber: canonicalPhone,
        pan: normalizedPan,
      }),
    };

    if (existing) {
      const updated = await db
        .update(profiles)
        .set(updateData)
        .where(eq(profiles.id, existing.id))
        .returning(profileSelectFields);

      if (canonicalPhone && user.id) {
        const sync = await syncPhoneToSupabaseAuth(user.id, canonicalPhone);
        if (!sync.ok) {
          console.warn("[api/profile] failed to sync phone to Supabase auth:", sync.error);
        }
      }

      return NextResponse.json({
        ok: true,
        profile: buildProfileResponse(updated[0], user.email),
      });
    } else {
      const inserted = await db
        .insert(profiles)
        .values({
          userId: user.id,
          email: normalizedEmail,
          ...updateData,
          createdAt: now,
        })
        .returning(profileSelectFields);

      if (canonicalPhone && user.id) {
        const sync = await syncPhoneToSupabaseAuth(user.id, canonicalPhone);
        if (!sync.ok) {
          console.warn("[api/profile] failed to sync phone to Supabase auth:", sync.error);
        }
      }

      return NextResponse.json({
        ok: true,
        profile: buildProfileResponse(inserted[0], user.email),
      });
    }
  } catch (e) {
    if (isUniqueViolation(e, "idx_profiles_phone_digits_unique")) {
      return NextResponse.json(
        { ok: false, error: "This phone number is already used by another account. Use a different number." },
        { status: 409 }
      );
    }
    return handleApiError(e, API_ERRORS.PROFILE_UPDATE);
  }
}
