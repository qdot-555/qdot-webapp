import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { companyGstRegistrations, companyProfiles } from "@/db/schema";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { gstRegistrationSchema } from "@/lib/validations/company-statutory";
import { emptyToNull, getOrCreatePrimaryCompanyProfile } from "../../_shared";

const gstSelect = {
  id: companyGstRegistrations.id,
  orgId: companyGstRegistrations.orgId,
  companyProfileId: companyGstRegistrations.companyProfileId,
  state: companyGstRegistrations.state,
  registrationType: companyGstRegistrations.registrationType,
  assesseeOfOtherTerritory: companyGstRegistrations.assesseeOfOtherTerritory,
  gstin: companyGstRegistrations.gstin,
  gstr1Periodicity: companyGstRegistrations.gstr1Periodicity,
  registrationStatus: companyGstRegistrations.registrationStatus,
  gstUsername: companyGstRegistrations.gstUsername,
  modeOfFiling: companyGstRegistrations.modeOfFiling,
  eInvoiceApplicable: companyGstRegistrations.eInvoiceApplicable,
  eWayBillApplicable: companyGstRegistrations.eWayBillApplicable,
  eWayBillApplicableFrom: companyGstRegistrations.eWayBillApplicableFrom,
  eWayBillIntrastate: companyGstRegistrations.eWayBillIntrastate,
  isPrimary: companyGstRegistrations.isPrimary,
  deactivatedFrom: companyGstRegistrations.deactivatedFrom,
  createdAt: companyGstRegistrations.createdAt,
  updatedAt: companyGstRegistrations.updatedAt,
} as const;

type GstRow = {
  id: string;
  orgId: string | null;
  companyProfileId: string;
  state: string;
  registrationType: string;
  assesseeOfOtherTerritory: string | null;
  gstin: string | null;
  gstr1Periodicity: string | null;
  registrationStatus: string | null;
  gstUsername: string | null;
  modeOfFiling: string | null;
  eInvoiceApplicable: string | null;
  eWayBillApplicable: string | null;
  eWayBillApplicableFrom: string | null;
  eWayBillIntrastate: string | null;
  isPrimary: string | null;
  deactivatedFrom: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function toGstResponse(row: GstRow) {
  return {
    id: row.id,
    orgId: row.orgId,
    companyProfileId: row.companyProfileId,
    state: row.state,
    registrationType: row.registrationType,
    assesseeOfOtherTerritory: (row.assesseeOfOtherTerritory as "true" | "false") ?? "false",
    gstin: row.gstin ?? "",
    gstr1Periodicity: row.gstr1Periodicity ?? "Monthly",
    registrationStatus: row.registrationStatus ?? "Active",
    gstUsername: row.gstUsername ?? "",
    modeOfFiling: row.modeOfFiling ?? "Not Applicable",
    eInvoiceApplicable: (row.eInvoiceApplicable as "true" | "false") ?? "false",
    eWayBillApplicable: (row.eWayBillApplicable as "true" | "false") ?? "false",
    eWayBillApplicableFrom: row.eWayBillApplicableFrom,
    eWayBillIntrastate: (row.eWayBillIntrastate as "true" | "false") ?? "false",
    isPrimary: (row.isPrimary as "true" | "false") ?? "false",
    deactivatedFrom: row.deactivatedFrom,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

async function clearOtherPrimaries(companyProfileId: string, exceptId: string) {
  const rows = await db
    .select({ id: companyGstRegistrations.id })
    .from(companyGstRegistrations)
    .where(eq(companyGstRegistrations.companyProfileId, companyProfileId));

  for (const row of rows) {
    if (row.id === exceptId) continue;
    await db
      .update(companyGstRegistrations)
      .set({ isPrimary: "false", updatedAt: new Date() })
      .where(eq(companyGstRegistrations.id, row.id));
  }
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

  const parse = gstRegistrationSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  try {
    const profile = await getOrCreatePrimaryCompanyProfile(orgId);
    if (!profile) {
      return NextResponse.json(
        { ok: false, error: "Company profile not found" },
        { status: 404 }
      );
    }

    const existing = (
      await db
        .select(gstSelect)
        .from(companyGstRegistrations)
        .where(
          and(
            eq(companyGstRegistrations.id, id),
            or(
              eq(companyGstRegistrations.companyProfileId, profile.id),
              eq(companyGstRegistrations.orgId, orgId)
            )
          )
        )
        .limit(1)
    )[0] as GstRow | undefined;

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "GST registration not found" },
        { status: 404 }
      );
    }

    const data = parse.data;
    const makePrimary = data.isPrimary === "true";
    if (makePrimary) {
      await clearOtherPrimaries(profile.id, id);
    }

    const gstin = emptyToNull(data.gstin)?.toUpperCase() ?? null;
    const updated = (
      await db
        .update(companyGstRegistrations)
        .set({
          state: data.state,
          registrationType: data.registrationType,
          assesseeOfOtherTerritory: data.assesseeOfOtherTerritory,
          gstin,
          gstr1Periodicity: data.gstr1Periodicity,
          registrationStatus: data.registrationStatus,
          gstUsername: emptyToNull(data.gstUsername),
          modeOfFiling: data.modeOfFiling,
          eInvoiceApplicable: data.eInvoiceApplicable,
          eWayBillApplicable: data.eWayBillApplicable,
          eWayBillApplicableFrom: data.eWayBillApplicableFrom || null,
          eWayBillIntrastate: data.eWayBillIntrastate,
          isPrimary: makePrimary ? "true" : "false",
          deactivatedFrom: data.deactivatedFrom || null,
          updatedAt: new Date(),
        })
        .where(eq(companyGstRegistrations.id, id))
        .returning(gstSelect)
    )[0] as GstRow | undefined;

    if (updated && makePrimary) {
      await db
        .update(companyProfiles)
        .set({
          gstNumber: emptyToNull(updated.gstin),
          updatedAt: new Date(),
        })
        .where(eq(companyProfiles.id, profile.id));
    }

    return NextResponse.json({
      ok: true,
      registration: updated ? toGstResponse(updated) : null,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_GST_UPDATE);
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
      return NextResponse.json(
        { ok: false, error: "Company profile not found" },
        { status: 404 }
      );
    }

    const existing = (
      await db
        .select(gstSelect)
        .from(companyGstRegistrations)
        .where(
          and(
            eq(companyGstRegistrations.id, id),
            or(
              eq(companyGstRegistrations.companyProfileId, profile.id),
              eq(companyGstRegistrations.orgId, orgId)
            )
          )
        )
        .limit(1)
    )[0] as GstRow | undefined;

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "GST registration not found" },
        { status: 404 }
      );
    }

    await db
      .delete(companyGstRegistrations)
      .where(eq(companyGstRegistrations.id, id));

    if (existing.isPrimary === "true") {
      const nextPrimary = (
        await db
          .select(gstSelect)
          .from(companyGstRegistrations)
          // A Tax Deductor (GST TDS) GSTIN is never primary: invoices are not issued under it.
          .where(
            and(
              eq(companyGstRegistrations.companyProfileId, profile.id),
              or(
                isNull(companyGstRegistrations.registrationType),
                ne(companyGstRegistrations.registrationType, "Tax Deductor")
              )
            )
          )
          .limit(1)
      )[0] as GstRow | undefined;

      if (nextPrimary) {
        await db
          .update(companyGstRegistrations)
          .set({ isPrimary: "true", updatedAt: new Date() })
          .where(eq(companyGstRegistrations.id, nextPrimary.id));
        await db
          .update(companyProfiles)
          .set({
            gstNumber: emptyToNull(nextPrimary.gstin),
            updatedAt: new Date(),
          })
          .where(eq(companyProfiles.id, profile.id));
      }
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_GST_DELETE);
  }
}
