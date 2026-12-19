import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/data/store";
import { billingTdsDeductions } from "@/db/schema";
import { returnPeriod } from "@/lib/billing/gst-export/gstr1";
import { periodLabel, periodTag } from "@/lib/billing/gst-export/summary";
import { billingError, billingFailure, requireBillingContext } from "@/lib/billing/server";
import { gstr7DueDate, gstr7Totals, tdsDeductionSchema } from "@/lib/billing/tds";
import { buildGstr7Excel } from "@/lib/billing/tds-excel";
import { companyGstins, deductionValues, toDeduction } from "@/lib/billing/tds-server";
import { todayIst } from "@/lib/billing/types";

export const runtime = "nodejs";

const NO_GSTIN =
  "There is no GSTIN to file GSTR-7 under. Add your GSTIN (the TDS registration) in the organization profile.";

/**
 * GET /api/billing/tds?period=YYYY-MM&gstin=…&format=summary|excel
 *
 * GSTR-7 for a month: the TDS deducted on payments to suppliers made in it,
 * under one of the company's GSTINs. GSTR-7 is monthly only.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const params = req.nextUrl.searchParams;
  const format = (params.get("format") ?? "summary").toLowerCase();
  if (format !== "summary" && format !== "excel") return billingError("Supported formats: summary, excel.", 400);
  const period = params.get("period") ?? "";
  const range = returnPeriod(period, 1);
  if (!range) return billingError("Pick a month like 2026-11.", 400);

  try {
    const { gstins, company } = await companyGstins(ctx.orgId);
    const requested = params.get("gstin")?.trim().toUpperCase();
    const gstin = requested && gstins.includes(requested) ? requested : gstins[0];
    if (!gstin) return billingError(NO_GSTIN, 400);

    const rows = (
      await db
        .select()
        .from(billingTdsDeductions)
        .where(
          and(
            eq(billingTdsDeductions.workspaceId, ctx.workspaceId),
            eq(billingTdsDeductions.gstin, gstin),
            gte(billingTdsDeductions.paidOn, range.from),
            lte(billingTdsDeductions.paidOn, range.to)
          )
        )
        .orderBy(asc(billingTdsDeductions.paidOn), asc(billingTdsDeductions.createdAt))
    ).map(toDeduction);

    if (format === "excel") {
      const file = buildGstr7Excel(rows, { gstin, company, periodLabel: periodLabel(period, 1), dueBy: gstr7DueDate(period) });
      return new Response(Buffer.from(file), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${gstin}_GSTR7_${periodTag(range.fp, 1)}.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      {
        ok: true,
        period: { period, ...range },
        gstin,
        gstins,
        dueBy: gstr7DueDate(period),
        rows,
        totals: gstr7Totals(rows),
        canEdit: ctx.canEdit,
        canManage: ctx.canManage,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    return billingFailure(e, "prepare GSTR-7");
  }
}

/** POST /api/billing/tds — record TDS deducted on a payment to a supplier. */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view GSTR-7, but not record deductions.", 403);

  const parsed = tdsDeductionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  if (parsed.data.paidOn > todayIst()) return billingError("The date of payment cannot be in the future.", 400);

  try {
    const { gstins } = await companyGstins(ctx.orgId);
    if (!gstins.includes(parsed.data.gstin)) return billingError("File under one of your company's GSTINs.", 400);

    const [row] = await db
      .insert(billingTdsDeductions)
      .values({
        ...deductionValues(parsed.data),
        orgId: ctx.orgId,
        workspaceId: ctx.workspaceId,
        createdByUserId: ctx.userId,
      })
      .returning();
    return NextResponse.json({ ok: true, deduction: toDeduction(row) }, { status: 201 });
  } catch (e) {
    return billingFailure(e, "record the deduction");
  }
}
