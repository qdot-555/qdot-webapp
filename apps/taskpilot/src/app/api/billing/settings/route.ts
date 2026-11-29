import { NextRequest, NextResponse } from "next/server";
import {
  billingError,
  billingFailure,
  loadBillingSettings,
  loadCompany,
  pickRegistration,
  requireBillingContext,
  saveBillingSettings,
  sellerSnapshot,
} from "@/lib/billing/server";
import { seriesSummaries } from "@/lib/billing/series-server";
import { billingSettingsInputSchema, prefixForRegistration, type BillingSettings } from "@/lib/billing/settings";
import { currentIndianFyKey } from "@/lib/fy/indian";

/**
 * GET /api/billing/settings — the settings, the company details a document will
 * print, its GST registrations, and the next number in every series.
 */
export async function GET() {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const [settings, company] = await Promise.all([loadBillingSettings(ctx.orgId), loadCompany(ctx.orgId)]);
    const fy = currentIndianFyKey();
    const series = await seriesSummaries(ctx.orgId, settings, company.registrations, fy);
    const primaryNext = (docType: string) =>
      series.find((s) => s.docType === docType && s.registrationId === null && s.isDefault)?.number;
    return NextResponse.json({
      ok: true,
      settings,
      seller: sellerSnapshot(company, settings, pickRegistration(company, null)),
      // What prints once the uploaded logo is removed.
      profileLogoUrl: sellerSnapshot(company, { ...settings, logoUrl: "" }, pickRegistration(company, null)).logoUrl,
      registrations: company.registrations,
      gstStatus: company.gstStatus,
      reverseChargeAllowed: company.reverseChargeAllowed,
      fy,
      series,
      nextNumbers: {
        invoice: primaryNext("invoice"),
        quotation: primaryNext("quotation"),
        credit_note: primaryNext("credit_note"),
        debit_note: primaryNext("debit_note"),
        delivery_challan: primaryNext("delivery_challan"),
      },
      canEdit: ctx.canEdit,
      canManage: ctx.canManage,
    });
  } catch (e) {
    return billingFailure(e, "load billing settings");
  }
}

/** PUT /api/billing/settings — owners and admins. */
export async function PUT(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canManage) return billingError("Only owners and admins can change billing settings.", 403);

  const body: unknown = await req.json().catch(() => null);
  // A tab opened before the billing logo existed sends no logoUrl, and one
  // opened before delivery challans sends no challan series; keep the saved ones.
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const lacksSeries = (key: "prefixes" | "suffixes") => {
    const lists = record?.[key];
    return !!lists && typeof lists === "object" && !("delivery_challan" in lists);
  };
  if (record && (!("logoUrl" in record) || lacksSeries("prefixes") || lacksSeries("suffixes"))) {
    try {
      const saved = await loadBillingSettings(ctx.orgId);
      if (!("logoUrl" in record)) record.logoUrl = saved.logoUrl;
      for (const key of ["prefixes", "suffixes"] as const) {
        if (lacksSeries(key)) {
          (record[key] as Record<string, unknown>).delivery_challan = saved[key].delivery_challan;
        }
      }
    } catch (e) {
      return billingFailure(e, "save billing settings");
    }
  }
  const parsed = billingSettingsInputSchema.safeParse(body);
  if (!parsed.success) {
    return billingError(parsed.error.issues[0]?.message ?? "Invalid settings", 400);
  }

  try {
    const company = await loadCompany(ctx.orgId);
    const known = new Set(company.registrations.map((r) => r.id).filter(Boolean));
    const input = parsed.data as BillingSettings;
    for (const list of Object.values(input.prefixes)) {
      for (const p of list) {
        if (p.registrationId && !known.has(p.registrationId)) {
          return billingError(`${p.value} is set for a GSTIN that is no longer an active registration.`, 400);
        }
      }
    }
    // The single invoice prefix older readers use stays the primary default.
    const settings: BillingSettings = {
      ...input,
      invoicePrefix: prefixForRegistration(input, "invoice", null)?.value ?? input.invoicePrefix,
    };
    const saved = await saveBillingSettings(ctx.orgId, settings);
    if (!saved) return billingError("Organization not found.", 404);
    return NextResponse.json({ ok: true, settings });
  } catch (e) {
    return billingFailure(e, "save billing settings");
  }
}
