import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { billingError, loadCompany, requireBillingContext } from "@/lib/billing/server";
import { returnPeriod } from "@/lib/billing/gst-export/gstr1";
import { Gstr2ParseError, parseGstr2, reconcile } from "@/lib/purchases/gstr2b";
import { periodMonths } from "@/lib/purchases/itc";
import { loadBooksForMatch, purchaseFailure } from "@/lib/purchases/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/** A portal file is a few MB at most; anything far larger is not one. */
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * POST /api/billing/purchases/gstr2b  body: the GSTR-2B or GSTR-2A JSON file
 *
 * Reads the file and matches it against the purchase bills of the GSTIN it is
 * for: matched, differing, only in 2B, only in the books.
 */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return billingError("That file is too large to be a GSTR-2B download.", 413);
  }
  const text = await req.text().catch(() => "");
  if (!text) return billingError("Pick the JSON file downloaded from the GST portal.", 400);
  if (text.length > MAX_BYTES) return billingError("That file is too large to be a GSTR-2B download.", 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return billingError("That file is not JSON. Download GSTR-2B as JSON from the portal (unzip it first if it came as a .zip).", 400);
  }

  try {
    const parsed = parseGstr2(raw);
    const company = await loadCompany(ctx.orgId);
    const ours = company.registrations.flatMap((r) => (r.gstin ? [r.gstin.toUpperCase()] : []));
    if (!parsed.gstin || !ours.includes(parsed.gstin)) {
      return billingError(
        `This ${parsed.kind === "2B" ? "GSTR-2B" : "GSTR-2A"} is for ${parsed.gstin || "another GSTIN"}, which is not one of this organization's GSTINs.`,
        400
      );
    }
    const month = `${parsed.period.slice(2)}-${parsed.period.slice(0, 2)}`;
    const range = returnPeriod(month, 1);
    if (!range) return billingError("The file's return period could not be read.", 400);
    const months = periodMonths(range.from, 1);
    const books = await loadBooksForMatch(ctx.workspaceId, parsed.gstin, range, months);
    const result = reconcile(parsed, books, months);
    return NextResponse.json(
      {
        ok: true,
        kind: parsed.kind,
        gstin: parsed.gstin,
        period: parsed.period,
        generatedOn: parsed.generatedOn,
        notes: parsed.notes,
        entries: parsed.entries.length,
        canEdit: ctx.canEdit,
        ...result,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    if (e instanceof Gstr2ParseError) return billingError(e.message, 400);
    return purchaseFailure(e, "read the file");
  }
}
