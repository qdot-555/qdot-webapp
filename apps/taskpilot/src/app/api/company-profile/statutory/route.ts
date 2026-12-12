import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getServerUser, getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import {
  companyCreditDaysHistory,
  companyMsmeHistory,
  companyProfiles,
} from "@/db/schema";
import { handleApiError } from "@/lib/api-error";
import { API_ERRORS } from "@/lib/constants";
import { companyStatutorySchema } from "@/lib/validations/company-statutory";
import {
  normalizeTdsDetails,
  normalizeTcsDetails,
  normalizeVatDetails,
  normalizeExciseDetails,
  normalizeServiceTaxDetails,
  normalizeGstRateDetails,
  DEFAULT_TDS_DETAILS,
  DEFAULT_TCS_DETAILS,
  DEFAULT_VAT_DETAILS,
  DEFAULT_EXCISE_DETAILS,
  DEFAULT_SERVICE_TAX_DETAILS,
  DEFAULT_GST_RATE_DETAILS,
} from "@/lib/company/statutory";
import { emptyToNull, getPrimaryCompanyProfile, getOrCreatePrimaryCompanyProfile } from "../_shared";

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function toStatutoryResponse(
  row: NonNullable<Awaited<ReturnType<typeof getPrimaryCompanyProfile>>>
) {
  return {
    cinNumber: row.cinNumber ?? "",
    msmeRegistrationNumber: row.msmeRegistrationNumber ?? "",
    msmeRegistrationType: row.msmeRegistrationType ?? "",
    msmeCreditDays: row.msmeCreditDays ?? 45,
    gstRateDetails: normalizeGstRateDetails(row.gstRateDetails),
    tdsDetails: normalizeTdsDetails(row.tdsDetails),
    tcsDetails: normalizeTcsDetails(row.tcsDetails),
    vatDetails: normalizeVatDetails(row.vatDetails),
    exciseDetails: normalizeExciseDetails(row.exciseDetails),
    serviceTaxDetails: normalizeServiceTaxDetails(row.serviceTaxDetails),
  };
}

function mapMsmeHistory(rows: Array<{
  id: string;
  registrationNumber: string | null;
  registrationType: string | null;
  effectiveFrom: string;
  notes: string | null;
  createdAt: Date;
}>) {
  return rows.map((r) => ({
    id: r.id,
    registrationNumber: r.registrationNumber,
    registrationType: r.registrationType,
    effectiveFrom: r.effectiveFrom,
    notes: r.notes,
    createdAt:
      r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }));
}

function mapCreditHistory(rows: Array<{
  id: string;
  creditDays: number;
  effectiveFrom: string;
  notes: string | null;
  createdAt: Date;
}>) {
  return rows.map((r) => ({
    id: r.id,
    creditDays: r.creditDays,
    effectiveFrom: r.effectiveFrom,
    notes: r.notes,
    createdAt:
      r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }));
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
    const row = await getPrimaryCompanyProfile(orgId);
    if (!row) {
      return NextResponse.json({
        ok: true,
        statutory: {
          cinNumber: "",
          msmeRegistrationNumber: "",
          msmeRegistrationType: "",
          msmeCreditDays: 45,
          gstRateDetails: DEFAULT_GST_RATE_DETAILS,
          tdsDetails: DEFAULT_TDS_DETAILS,
          tcsDetails: DEFAULT_TCS_DETAILS,
          vatDetails: DEFAULT_VAT_DETAILS,
          exciseDetails: DEFAULT_EXCISE_DETAILS,
          serviceTaxDetails: DEFAULT_SERVICE_TAX_DETAILS,
        },
        msmeHistory: [],
        creditDaysHistory: [],
        companyProfileId: null,
      });
    }

    const [msmeHistory, creditDaysHistory] = await Promise.all([
      db
        .select({
          id: companyMsmeHistory.id,
          registrationNumber: companyMsmeHistory.registrationNumber,
          registrationType: companyMsmeHistory.registrationType,
          effectiveFrom: companyMsmeHistory.effectiveFrom,
          notes: companyMsmeHistory.notes,
          createdAt: companyMsmeHistory.createdAt,
        })
        .from(companyMsmeHistory)
        .where(eq(companyMsmeHistory.companyProfileId, row.id))
        .orderBy(desc(companyMsmeHistory.effectiveFrom), desc(companyMsmeHistory.createdAt)),
      db
        .select({
          id: companyCreditDaysHistory.id,
          creditDays: companyCreditDaysHistory.creditDays,
          effectiveFrom: companyCreditDaysHistory.effectiveFrom,
          notes: companyCreditDaysHistory.notes,
          createdAt: companyCreditDaysHistory.createdAt,
        })
        .from(companyCreditDaysHistory)
        .where(eq(companyCreditDaysHistory.companyProfileId, row.id))
        .orderBy(
          desc(companyCreditDaysHistory.effectiveFrom),
          desc(companyCreditDaysHistory.createdAt)
        ),
    ]);

    return NextResponse.json({
      ok: true,
      statutory: toStatutoryResponse(row),
      msmeHistory: mapMsmeHistory(msmeHistory),
      creditDaysHistory: mapCreditHistory(creditDaysHistory),
      companyProfileId: row.id,
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_STATUTORY_LOAD);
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

  const parse = companyStatutorySchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  try {
    const existing = await getOrCreatePrimaryCompanyProfile(orgId);
    if (!existing) {
      return NextResponse.json(
        {
          ok: false,
          error: "Create a company profile first before saving statutory details.",
        },
        { status: 400 }
      );
    }

    const data = parse.data;
    const updateData: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    const nextMsmeNumber =
      data.msmeRegistrationNumber !== undefined
        ? emptyToNull(data.msmeRegistrationNumber)
        : existing.msmeRegistrationNumber;
    const nextMsmeType =
      data.msmeRegistrationType !== undefined
        ? emptyToNull(data.msmeRegistrationType)
        : existing.msmeRegistrationType;
    const nextCreditDays =
      data.msmeCreditDays !== undefined
        ? (data.msmeCreditDays ?? 45)
        : (existing.msmeCreditDays ?? 45);

    if (data.cinNumber !== undefined) {
      updateData.cinNumber = emptyToNull(data.cinNumber);
    }
    if (data.msmeRegistrationNumber !== undefined) {
      updateData.msmeRegistrationNumber = nextMsmeNumber;
    }
    if (data.msmeRegistrationType !== undefined) {
      updateData.msmeRegistrationType = nextMsmeType;
    }
    if (data.msmeCreditDays !== undefined) {
      updateData.msmeCreditDays = nextCreditDays;
    }
    if (data.gstRateDetails !== undefined) {
      updateData.gstRateDetails = normalizeGstRateDetails(data.gstRateDetails);
    }
    if (data.tdsDetails !== undefined) {
      updateData.tdsDetails = normalizeTdsDetails(data.tdsDetails);
    }
    if (data.tcsDetails !== undefined) {
      updateData.tcsDetails = normalizeTcsDetails(data.tcsDetails);
    }
    if (data.vatDetails !== undefined) {
      updateData.vatDetails = normalizeVatDetails(data.vatDetails);
    }
    if (data.exciseDetails !== undefined) {
      updateData.exciseDetails = normalizeExciseDetails(data.exciseDetails);
    }
    if (data.serviceTaxDetails !== undefined) {
      updateData.serviceTaxDetails = normalizeServiceTaxDetails(
        data.serviceTaxDetails
      );
    }

    const msmeChanged =
      (existing.msmeRegistrationNumber ?? null) !== (nextMsmeNumber ?? null) ||
      (existing.msmeRegistrationType ?? null) !== (nextMsmeType ?? null);
    const creditChanged = (existing.msmeCreditDays ?? 45) !== nextCreditDays;

    if (msmeChanged) {
      await db.insert(companyMsmeHistory).values({
        orgId: existing.orgId,
        companyProfileId: existing.id,
        registrationNumber: nextMsmeNumber,
        registrationType: nextMsmeType,
        effectiveFrom: data.msmeEffectiveFrom || todayIsoDate(),
        notes: emptyToNull(data.msmeHistoryNote),
      });
    }

    if (creditChanged) {
      await db.insert(companyCreditDaysHistory).values({
        orgId: existing.orgId,
        companyProfileId: existing.id,
        creditDays: nextCreditDays,
        effectiveFrom: data.creditDaysEffectiveFrom || todayIsoDate(),
        notes: emptyToNull(data.creditDaysHistoryNote),
      });
    }

    const updated = (
      await db
        .update(companyProfiles)
        .set(updateData)
        .where(eq(companyProfiles.id, existing.id))
        .returning({
          id: companyProfiles.id,
          orgId: companyProfiles.orgId,
          companyName: companyProfiles.companyName,
          gstNumber: companyProfiles.gstNumber,
          companyFeatures: companyProfiles.companyFeatures,
          cinNumber: companyProfiles.cinNumber,
          msmeRegistrationNumber: companyProfiles.msmeRegistrationNumber,
          msmeRegistrationType: companyProfiles.msmeRegistrationType,
          msmeCreditDays: companyProfiles.msmeCreditDays,
          gstRateDetails: companyProfiles.gstRateDetails,
          tdsDetails: companyProfiles.tdsDetails,
          tcsDetails: companyProfiles.tcsDetails,
          vatDetails: companyProfiles.vatDetails,
          exciseDetails: companyProfiles.exciseDetails,
          serviceTaxDetails: companyProfiles.serviceTaxDetails,
        })
    )[0];

    const [msmeHistory, creditDaysHistory] = await Promise.all([
      db
        .select({
          id: companyMsmeHistory.id,
          registrationNumber: companyMsmeHistory.registrationNumber,
          registrationType: companyMsmeHistory.registrationType,
          effectiveFrom: companyMsmeHistory.effectiveFrom,
          notes: companyMsmeHistory.notes,
          createdAt: companyMsmeHistory.createdAt,
        })
        .from(companyMsmeHistory)
        .where(eq(companyMsmeHistory.companyProfileId, existing.id))
        .orderBy(desc(companyMsmeHistory.effectiveFrom), desc(companyMsmeHistory.createdAt)),
      db
        .select({
          id: companyCreditDaysHistory.id,
          creditDays: companyCreditDaysHistory.creditDays,
          effectiveFrom: companyCreditDaysHistory.effectiveFrom,
          notes: companyCreditDaysHistory.notes,
          createdAt: companyCreditDaysHistory.createdAt,
        })
        .from(companyCreditDaysHistory)
        .where(eq(companyCreditDaysHistory.companyProfileId, existing.id))
        .orderBy(
          desc(companyCreditDaysHistory.effectiveFrom),
          desc(companyCreditDaysHistory.createdAt)
        ),
    ]);

    return NextResponse.json({
      ok: true,
      statutory: updated ? toStatutoryResponse(updated) : null,
      msmeHistory: mapMsmeHistory(msmeHistory),
      creditDaysHistory: mapCreditHistory(creditDaysHistory),
    });
  } catch (e) {
    return handleApiError(e, API_ERRORS.COMPANY_STATUTORY_UPDATE);
  }
}
