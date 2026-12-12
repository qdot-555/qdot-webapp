import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyPriceLevels } from "@/db/schema";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { priceLevelSchema } from "@/lib/validations/company-statutory";
import { emptyToNull, getPrimaryCompanyProfile, getOrCreatePrimaryCompanyProfile } from "../_shared";
import { normalizeCompanyFeatures } from "@/lib/company/statutory";

const selectFields = {
  id: companyPriceLevels.id,
  orgId: companyPriceLevels.orgId,
  companyProfileId: companyPriceLevels.companyProfileId,
  name: companyPriceLevels.name,
  description: companyPriceLevels.description,
  isDefault: companyPriceLevels.isDefault,
  sortOrder: companyPriceLevels.sortOrder,
  createdAt: companyPriceLevels.createdAt,
  updatedAt: companyPriceLevels.updatedAt,
} as const;

function toResponse(row: {
  id: string;
  orgId: string | null;
  companyProfileId: string;
  name: string;
  description: string | null;
  isDefault: string | null;
  sortOrder: number | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isDefault: (row.isDefault as "true" | "false") ?? "false",
    sortOrder: row.sortOrder ?? 0,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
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
    const profile = await getPrimaryCompanyProfile(orgId);
    if (!profile) {
      return NextResponse.json({ ok: true, priceLevels: [], companyProfileId: null });
    }

    const rows = await db
      .select(selectFields)
      .from(companyPriceLevels)
      .where(eq(companyPriceLevels.companyProfileId, profile.id))
      .orderBy(asc(companyPriceLevels.sortOrder), asc(companyPriceLevels.name));

    return NextResponse.json({
      ok: true,
      priceLevels: rows.map(toResponse),
      companyProfileId: profile.id,
      enabled:
        normalizeCompanyFeatures(profile.companyFeatures).enableMultiplePriceLevels ===
        "true",
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_PRICE_LEVELS_LOAD);
  }
}

export async function POST(req: NextRequest) {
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

  const parse = priceLevelSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  try {
    const profile = await getOrCreatePrimaryCompanyProfile(orgId);
    if (!profile) {
      return NextResponse.json(
        { ok: false, error: "Create a company profile first." },
        { status: 400 }
      );
    }

    const features = normalizeCompanyFeatures(profile.companyFeatures);
    if (features.enableMultiplePriceLevels !== "true") {
      return NextResponse.json(
        {
          ok: false,
          error: "Enable multiple price levels under Company Features first.",
        },
        { status: 400 }
      );
    }

    const data = parse.data;
    if (data.isDefault === "true") {
      await db
        .update(companyPriceLevels)
        .set({ isDefault: "false", updatedAt: new Date() })
        .where(eq(companyPriceLevels.companyProfileId, profile.id));
    }

    const now = new Date();
    const inserted = (
      await db
        .insert(companyPriceLevels)
        .values({
          orgId: profile.orgId,
          companyProfileId: profile.id,
          name: data.name.trim(),
          description: emptyToNull(data.description),
          isDefault: data.isDefault,
          sortOrder: data.sortOrder ?? 0,
          createdAt: now,
          updatedAt: now,
        })
        .returning(selectFields)
    )[0];

    return NextResponse.json({
      ok: true,
      priceLevel: inserted ? toResponse(inserted) : null,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_PRICE_LEVELS_CREATE);
  }
}
