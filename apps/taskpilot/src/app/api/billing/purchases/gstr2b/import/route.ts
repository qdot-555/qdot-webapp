import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { billingError, requireBillingContext } from "@/lib/billing/server";
import type { Gstr2Entry } from "@/lib/purchases/gstr2b";
import { importGstr2Entries, purchaseFailure } from "@/lib/purchases/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const paise = z.number().int().finite();
const rateRow = z.object({ rate: z.number().min(0).max(100), taxable: paise, igst: paise, cgst: paise, sgst: paise, cess: paise });
const entry = z.object({
  key: z.string().max(200),
  section: z.enum(["b2b", "b2ba", "cdnr", "cdnra", "impg", "impgsez"]),
  kind: z.enum(["bill", "credit_note", "debit_note"]),
  supplierGstin: z.string().max(15).nullable(),
  supplierName: z.string().max(300),
  number: z.string().min(1).max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pos: z.string().max(2).nullable(),
  reverseCharge: z.boolean(),
  itcAvailable: z.boolean(),
  reason: z.string().max(500).nullable(),
  supplierFiledOn: z.string().nullable(),
  value: paise,
  taxable: paise,
  igst: paise,
  cgst: paise,
  sgst: paise,
  cess: paise,
  rates: z.array(rateRow).min(1).max(50),
});
const body = z.object({
  gstin: z.string().regex(/^[0-9A-Z]{15}$/),
  period: z.string().regex(/^(0[1-9]|1[0-2])\d{4}$/),
  entries: z.array(entry).min(1, "Pick at least one entry.").max(300, "Import up to 300 at a time."),
});

/** POST /api/billing/purchases/gstr2b/import: saves 2B entries missing from the books as purchase bills. */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("You can view purchases, but not record them.", 403);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Check what was picked.", 400);
  try {
    const results = await importGstr2Entries(ctx, parsed.data.entries as Gstr2Entry[], {
      gstin: parsed.data.gstin,
      period: parsed.data.period,
    });
    return NextResponse.json({ ok: true, results, saved: results.filter((r) => r.ok).length });
  } catch (e) {
    return purchaseFailure(e, "import the bills");
  }
}
