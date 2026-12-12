import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyProfiles } from "@/db/schema";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { companyFeaturesSchema } from "@/lib/validations/company-statutory";
import {
  normalizeCompanyFeatures,
  DEFAULT_COMPANY_FEATURES,
} from "@/lib/company/statutory";
import { getPrimaryCompanyProfile, getOrCreatePrimaryCompanyProfile } from "../_shared";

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
    const row = await getPrimaryCompanyProfile(orgId);
    const features = row
      ? normalizeCompanyFeatures(row.companyFeatures)
      : DEFAULT_COMPANY_FEATURES;
    return NextResponse.json({
      ok: true,
      features,
      companyProfileId: row?.id ?? null,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_FEATURES_LOAD);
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

  const parse = companyFeaturesSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  try {
    const existing = await getOrCreatePrimaryCompanyProfile(orgId);
    if (!existing) {
      return NextResponse.json(
        {
          ok: false,
          error: "Create a company profile first before configuring features.",
        },
        { status: 400 }
      );
    }

    const features = normalizeCompanyFeatures(parse.data);
    const updated = (
      await db
        .update(companyProfiles)
        .set({ companyFeatures: features, updatedAt: new Date() })
        .where(eq(companyProfiles.id, existing.id))
        .returning({
          companyFeatures: companyProfiles.companyFeatures,
        })
    )[0];

    return NextResponse.json({
      ok: true,
      features: normalizeCompanyFeatures(updated?.companyFeatures),
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_FEATURES_UPDATE);
  }
}
