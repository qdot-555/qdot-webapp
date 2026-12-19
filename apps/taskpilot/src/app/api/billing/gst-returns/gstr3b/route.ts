import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { billingError, billingFailure, requireBillingContext } from "@/lib/billing/server";
import { GstExportError } from "@/lib/billing/gst-export";
import { buildGstr3b } from "@/lib/billing/gst-export/gstr3b";
import { buildGstr3bExcel } from "@/lib/billing/gst-export/gstr3b-excel";
import { loadPeriodReturn } from "@/lib/billing/gst-export/period-return";
import { periodLabel, periodTag } from "@/lib/billing/gst-export/summary";
import { PdfUnavailableError, renderPdf } from "@/lib/billing/pdf";
import { unavailableReason } from "@/lib/billing/pdf-batch";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/billing/gst-returns/gstr3b?period=YYYY-MM&months=1|3&gstin=…&format=summary|excel
 *
 * GSTR-3B's outward figures for the period, worked out from the same register
 * as GSTR-1: 3.1, 3.2 by place of supply, and the tax payable before ITC.
 * ITC and inward reverse charge come from GSTR-2B on the portal.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const params = req.nextUrl.searchParams;
  const format = (params.get("format") ?? "summary").toLowerCase();
  if (!["summary", "excel", "xlsx", "pdf"].includes(format)) {
    return billingError("Supported formats: summary, excel, pdf.", 400);
  }

  try {
    const loaded = await loadPeriodReturn(ctx, params);
    if ("error" in loaded) return billingError(loaded.error, 400);
    const { period, months, range, gstin, gstins, register, issues } = loaded;
    const gstr3b = buildGstr3b(register);

    if (format === "pdf") {
      const q = new URLSearchParams({ period, months: String(months), gstin });
      try {
        const pdf = await renderPdf({
          path: `/print/billing/gstr3b?${q.toString()}`,
          cookies: req.cookies.getAll(),
          workspaceId: ctx.workspaceId,
        });
        return new Response(Buffer.from(pdf), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${gstin}_GSTR3B_${periodTag(range.fp, months)}.pdf"`,
            "Cache-Control": "private, no-store",
          },
        });
      } catch (e) {
        if (e instanceof PdfUnavailableError) return billingError(unavailableReason(e), 503);
        throw e;
      }
    }

    if (format === "excel" || format === "xlsx") {
      return new Response(Buffer.from(buildGstr3bExcel(gstr3b, periodLabel(period, months))), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${gstin}_GSTR3B_${periodTag(range.fp, months)}.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      {
        ok: true,
        period: { period, months, ...range },
        gstin,
        gstins,
        gstr3b,
        // What to fix shows on GSTR-1; 3B only says how many there are.
        warnings: issues.filter((i) => i.level !== "info").length,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    if (e instanceof GstExportError) return billingError(e.message, 400);
    return billingFailure(e, "prepare GSTR-3B");
  }
}
