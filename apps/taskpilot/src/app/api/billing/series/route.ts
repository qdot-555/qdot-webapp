import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import {
  billingError,
  billingFailure,
  loadBillingSettings,
  loadCompany,
  requireBillingContext,
} from "@/lib/billing/server";
import { BillingInputError, seriesFor, setNextNumber } from "@/lib/billing/numbering";
import { SERIES_DOC_TYPES } from "@/lib/billing/settings";
import { currentIndianFyKey } from "@/lib/fy/indian";

const nextNumberSchema = z.object({
  docType: z.enum(SERIES_DOC_TYPES),
  prefixId: z.string().min(1).max(40),
  nextNumber: z.number().int("The next number is a whole number.").min(1, "The next number must be 1 or more.").max(9999, "The next number is at most 9999."),
});

/**
 * PUT /api/billing/series — set the next number of one prefix's series for
 * this financial year. Owners and admins.
 */
export async function PUT(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canManage) return billingError("Only owners and admins can change the next number.", 403);

  const parsed = nextNumberSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Invalid number", 400);
  const { docType, prefixId, nextNumber } = parsed.data;

  try {
    const [settings, company] = await Promise.all([loadBillingSettings(ctx.orgId), loadCompany(ctx.orgId)]);
    const entry = settings.prefixes[docType].find((p) => p.id === prefixId);
    if (!entry) throw new BillingInputError("Save the prefix before setting its next number.");
    const label = company.registrations.find((r) => r.id === entry.registrationId)?.label ?? "";
    const series = seriesFor(docType, settings, { id: entry.registrationId, label }, { prefixId });
    const fy = currentIndianFyKey();
    const number = await db.transaction((tx) => setNextNumber(tx, ctx.orgId, series, fy, nextNumber));
    return NextResponse.json({ ok: true, number });
  } catch (e) {
    return billingFailure(e, "set the next number");
  }
}
