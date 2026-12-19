import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { billingError, loadCompany, requireBillingContext } from "@/lib/billing/server";
import { todayIst } from "@/lib/billing/types";
import { createPurchase, listPurchases, purchaseFailure } from "@/lib/purchases/server";
import { purchaseInputSchema } from "@/lib/purchases/validation";

/**
 * GET /api/billing/purchases?kind=&status=&q=&from=&to=&fy=&vendorId=
 *
 * Purchase bills and supplier notes, with the tab counts and the company's
 * GSTINs (the ones a supplier can bill). With `only=company`, just the GSTINs,
 * for the bill form.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  try {
    const companyOnly = req.nextUrl.searchParams.get("only") === "company";
    const [list, company] = await Promise.all([
      companyOnly ? null : listPurchases(ctx, req.nextUrl.searchParams, todayIst()),
      loadCompany(ctx.orgId),
    ]);
    return NextResponse.json(
      {
        ok: true,
        ...(list ?? {}),
        registrations: company.registrations
          .filter((r) => !!r.gstin)
          .map((r) => ({ gstin: r.gstin, stateCode: r.stateCode, label: r.label })),
        companyStateCode: company.registrations[0]?.stateCode ?? null,
        canEdit: ctx.canEdit,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    return purchaseFailure(e, "load purchases");
  }
}

/** POST /api/billing/purchases: a new purchase bill or supplier note. */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view purchases, but not record them.", 403);
  const body = await req.json().catch(() => null);
  const parsed = purchaseInputSchema.safeParse(body);
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Check the bill.", 400);
  try {
    const { id } = await createPurchase(ctx, parsed.data);
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (e) {
    return purchaseFailure(e, "save the bill");
  }
}
