import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";

// Validation schema for subsidiary info
const SubsidiaryInfoSchema = z.object({
  name: z.string().min(1, "Subsidiary name is required"),
  businessType: z.string().optional(),
  website: z.string().url().optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

// Validation schema for branch info
const BranchInfoSchema = z.object({
  name: z.string().min(1, "Branch name is required"),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
});

const PatchSchema = z.object({
  companyName: z.string().min(1, "Company name is required").max(200),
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
  branchInfo: z.array(BranchInfoSchema).optional().nullable(),
  isDefault: z.enum(["true", "false"]).optional(),
});

export async function GET() {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Get the company profile for the organization
    // For now, get the first one (in production, filter by user's org membership)
    const row = (
      await db
        .select({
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
          branchInfo: companyProfiles.branchInfo,
          isDefault: companyProfiles.isDefault,
          createdAt: companyProfiles.createdAt,
          updatedAt: companyProfiles.updatedAt,
        })
        .from(companyProfiles)
        .limit(1)
    )[0];

    const companyProfile = row ?? {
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
      branchInfo: [],
      isDefault: "false",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    return NextResponse.json({ ok: true, companyProfile });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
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
    // Check if a company profile already exists
    const existing = (
      await db
        .select({ id: companyProfiles.id, orgId: companyProfiles.orgId })
        .from(companyProfiles)
        .limit(1)
    )[0];

    const now = new Date();
    const updateData = {
      companyName: data.companyName,
      logoUrl: data.logoUrl ?? null,
      tagline: data.tagline ?? null,
      tradeName: data.tradeName ?? null,
      gstNumber: data.gstNumber ?? null,
      panNumber: data.panNumber ?? null,
      address: data.address ?? null,
      companyEmail: data.companyEmail ?? null,
      companyPhone: data.companyPhone ?? null,
      businessType: data.businessType ?? null,
      website: data.website ?? null,
      billingAddress: data.billingAddress ?? null,
      shippingAddress: data.shippingAddress ?? null,
      subsidiaryInfo: data.subsidiaryInfo ?? null,
      branchInfo: data.branchInfo ?? null,
      isDefault: data.isDefault ?? "false",
      updatedAt: now,
    };

    const returnFields = {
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
      branchInfo: companyProfiles.branchInfo,
      isDefault: companyProfiles.isDefault,
      createdAt: companyProfiles.createdAt,
      updatedAt: companyProfiles.updatedAt,
    };

    if (existing) {
      const updated = await db
        .update(companyProfiles)
        .set(updateData)
        .where(eq(companyProfiles.id, existing.id))
        .returning(returnFields);
      return NextResponse.json({ ok: true, companyProfile: updated[0] });
    } else {
      // Create new company profile with a placeholder orgId
      // In production, this would be the user's actual organization ID
      const inserted = await db
        .insert(companyProfiles)
        .values({
          orgId: "00000000-0000-0000-0000-000000000000", // Placeholder org ID
          ...updateData,
          createdAt: now,
        })
        .returning(returnFields);
      return NextResponse.json({ ok: true, companyProfile: inserted[0] });
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

