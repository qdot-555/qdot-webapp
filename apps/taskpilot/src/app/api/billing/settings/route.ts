import { NextRequest, NextResponse } from "next/server";
import {
  billingError,
  billingFailure,
  loadBillingSettings,
  peekNumber,
  requireBillingContext,
  saveBillingSettings,
  sellerSnapshot,
} from "@/lib/billing/server";
import { billingSettingsSchema } from "@/lib/billing/settings";
import { currentIndianFyKey } from "@/lib/fy/indian";

/** GET /api/billing/settings — the settings, and the company details a document will print. */
export async function GET() {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  try {
    const settings = await loadBillingSettings(ctx.orgId);
    const fy = currentIndianFyKey();
    const [seller, invoice, quotation] = await Promise.all([
      sellerSnapshot(ctx.orgId, settings),
      peekNumber(ctx.orgId, "invoice", fy, settings),
      peekNumber(ctx.orgId, "quotation", fy, settings),
    ]);
    return NextResponse.json({
      ok: true,
      settings,
      seller,
      nextNumbers: { invoice, quotation },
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

  const parsed = billingSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return billingError(parsed.error.issues[0]?.message ?? "Invalid settings", 400);
  }

  try {
    const saved = await saveBillingSettings(ctx.orgId, parsed.data);
    if (!saved) return billingError("Organization not found.", 404);
    return NextResponse.json({ ok: true, settings: parsed.data });
  } catch (e) {
    return billingFailure(e, "save billing settings");
  }
}
