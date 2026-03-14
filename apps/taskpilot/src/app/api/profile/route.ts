import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, AppUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";

const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const PatchSchema = z.object({
  displayName: z.string().min(1, "Name is required").max(100),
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
  avatarUrl: z.string().url().max(500).optional().nullable().or(z.literal("")),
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

export async function GET() {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Normalize email for consistent lookups
  const normalizedEmail = user.email.toLowerCase().trim();

  try {
    const row = (
      await db
        .select({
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
          // Bank Details
          bankAccountNumber: profiles.bankAccountNumber,
          ifscCode: profiles.ifscCode,
          accountType: profiles.accountType,
          accountHolderType: profiles.accountHolderType,
          createdAt: profiles.createdAt,
          updatedAt: profiles.updatedAt,
        })
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1)
    )[0];

    const profile = row ?? {
      email: user.email,
      displayName: "",
      jobTitle: "",
      department: "",
      phoneNumber: "",
      address: "",
      city: "",
      state: "",
      country: "",
      pinCode: "",
      pan: "",
      consentGiven: "false",
      bio: "",
      avatarUrl: "",
      // Bank Details
      bankAccountNumber: "",
      ifscCode: "",
      accountType: null,
      accountHolderType: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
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

  // Normalize email for consistent lookups
  const normalizedEmail = user.email.toLowerCase().trim();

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

  const {
    displayName, jobTitle, department, phoneNumber, address, city, state, country, pinCode, pan, consentGiven, bio, avatarUrl,
    bankAccountNumber, ifscCode, accountType, accountHolderType
  } = parse.data;

  try {
    const existing = (
      await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(eq(profiles.email, normalizedEmail))
        .limit(1)
    )[0];

    const now = new Date();
    const updateData = {
      displayName,
      jobTitle: jobTitle ?? null,
      department: department ?? null,
      phoneNumber: phoneNumber ?? null,
      address: address ?? null,
      city: city ?? null,
      state: state ?? null,
      country: country ?? null,
      pinCode: pinCode ?? null,
      pan: pan ? pan.toUpperCase() : null,
      consentGiven: consentGiven ?? "false",
      bio: bio ?? null,
      avatarUrl: avatarUrl ?? null,
      // Bank Details
      bankAccountNumber: bankAccountNumber ?? null,
      ifscCode: ifscCode ? ifscCode.toUpperCase() : null,
      accountType: accountType ?? null,
      accountHolderType: accountHolderType ?? null,
      updatedAt: now,
    };

    const returnFields = {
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
      // Bank Details
      bankAccountNumber: profiles.bankAccountNumber,
      ifscCode: profiles.ifscCode,
      accountType: profiles.accountType,
      accountHolderType: profiles.accountHolderType,
      createdAt: profiles.createdAt,
      updatedAt: profiles.updatedAt,
    };

    if (existing) {
      const updated = await db
        .update(profiles)
        .set(updateData)
        .where(eq(profiles.email, normalizedEmail))
        .returning(returnFields);
      return NextResponse.json({ ok: true, profile: updated[0] });
    } else {
      // New profile requires userId - get it from authenticated user
      const inserted = await db
        .insert(profiles)
        .values({
          userId: user.id,
          email: normalizedEmail,
          ...updateData,
          createdAt: now
        })
        .returning(returnFields);
      return NextResponse.json({ ok: true, profile: inserted[0] });
    }
  } catch (e) {
    return handleApiError(e, API_ERRORS.PROFILE_UPDATE);
  }
}

