import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyPriceLevels } from "@/db/schema";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { priceLevelSchema } from "@/lib/validations/company-statutory";
import { emptyToNull, getOrCreatePrimaryCompanyProfile } from "../../_shared";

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

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

  const { id } = await params;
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
      return NextResponse.json({ ok: false, error: "Company profile not found" }, { status: 404 });
    }

    const existing = (
      await db
        .select(selectFields)
        .from(companyPriceLevels)
        .where(
          and(
            eq(companyPriceLevels.id, id),
            eq(companyPriceLevels.companyProfileId, profile.id)
          )
        )
        .limit(1)
    )[0];

    if (!existing) {
      return NextResponse.json({ ok: false, error: "Price level not found" }, { status: 404 });
    }

    const data = parse.data;
    if (data.isDefault === "true") {
      await db
        .update(companyPriceLevels)
        .set({ isDefault: "false", updatedAt: new Date() })
        .where(eq(companyPriceLevels.companyProfileId, profile.id));
    }

    const updated = (
      await db
        .update(companyPriceLevels)
        .set({
          name: data.name.trim(),
          description: emptyToNull(data.description),
          isDefault: data.isDefault,
          sortOrder: data.sortOrder ?? 0,
          updatedAt: new Date(),
        })
        .where(eq(companyPriceLevels.id, id))
        .returning(selectFields)
    )[0];

    return NextResponse.json({
      ok: true,
      priceLevel: updated ? toResponse(updated) : null,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_PRICE_LEVELS_UPDATE);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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

  const { id } = await params;

  try {
    const profile = await getOrCreatePrimaryCompanyProfile(orgId);
    if (!profile) {
      return NextResponse.json({ ok: false, error: "Company profile not found" }, { status: 404 });
    }

    const existing = (
      await db
        .select({ id: companyPriceLevels.id })
        .from(companyPriceLevels)
        .where(
          and(
            eq(companyPriceLevels.id, id),
            eq(companyPriceLevels.companyProfileId, profile.id)
          )
        )
        .limit(1)
    )[0];

    if (!existing) {
      return NextResponse.json({ ok: false, error: "Price level not found" }, { status: 404 });
    }

    await db.delete(companyPriceLevels).where(eq(companyPriceLevels.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_PRICE_LEVELS_DELETE);
  }
}
