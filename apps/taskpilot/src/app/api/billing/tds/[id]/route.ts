import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { billingTdsDeductions } from "@/db/schema";
import { billingError, billingFailure, isUuid, requireBillingContext } from "@/lib/billing/server";
import { tdsDeductionSchema } from "@/lib/billing/tds";
import { companyGstins, deductionValues, toDeduction } from "@/lib/billing/tds-server";
import { todayIst } from "@/lib/billing/types";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/billing/tds/[id] — correct a recorded deduction; the tax is worked out again. */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view GSTR-7, but not change deductions.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Deduction not found.", 404);

  const parsed = tdsDeductionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  if (parsed.data.paidOn > todayIst()) return billingError("The date of payment cannot be in the future.", 400);

  try {
    const { gstins } = await companyGstins(ctx.orgId);
    if (!gstins.includes(parsed.data.gstin)) return billingError("File under one of your company's GSTINs.", 400);

    const [row] = await db
      .update(billingTdsDeductions)
      .set({ ...deductionValues(parsed.data), updatedAt: new Date() })
      .where(and(eq(billingTdsDeductions.id, id), eq(billingTdsDeductions.workspaceId, ctx.workspaceId)))
      .returning();
    if (!row) return billingError("Deduction not found.", 404);
    return NextResponse.json({ ok: true, deduction: toDeduction(row) });
  } catch (e) {
    return billingFailure(e, "update the deduction");
  }
}

/** DELETE /api/billing/tds/[id] — owners and admins, for a deduction entered by mistake. */
export async function DELETE(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canManage) return billingError("Only owners and admins can delete deductions.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Deduction not found.", 404);

  try {
    const deleted = await db
      .delete(billingTdsDeductions)
      .where(and(eq(billingTdsDeductions.id, id), eq(billingTdsDeductions.workspaceId, ctx.workspaceId)))
      .returning({ id: billingTdsDeductions.id });
    if (deleted.length === 0) return billingError("Deduction not found.", 404);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return billingFailure(e, "delete the deduction");
  }
}
