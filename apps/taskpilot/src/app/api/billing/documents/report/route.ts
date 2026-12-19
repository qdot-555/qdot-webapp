import type { NextRequest } from "next/server";
import { billingError, billingFailure, requireBillingContext } from "@/lib/billing/server";
import { PdfUnavailableError, renderPdf } from "@/lib/billing/pdf";
import { buildRegisterExcel, registerFileBase } from "@/lib/billing/report/register-model";
import { loadRegister } from "@/lib/billing/report/register-server";
import { todayIst } from "@/lib/billing/types";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * GET /api/billing/documents/report?type=…&status=…&q=…&from=…&to=…&format=excel|pdf
 *
 * A Billing list as a register, under the same filters as the list on screen:
 * - excel: a bill-wise sheet (tax split, paid, balance, payment mode) and an
 *   item-wise sheet (HSN, quantity, rate, tax per line).
 * - pdf: the bill-wise register, printed landscape.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const params = new URLSearchParams(req.nextUrl.searchParams);
  const format = (params.get("format") ?? "excel").toLowerCase();
  if (format !== "excel" && format !== "xlsx" && format !== "pdf") {
    return billingError("Supported formats: excel, pdf.", 400);
  }
  params.delete("format");

  try {
    const loaded = await loadRegister(ctx, params);
    if ("error" in loaded) return billingError(loaded.error, 400);
    const base = registerFileBase(loaded.meta);

    if (format === "pdf") {
      const pdf = await renderPdf({
        path: `/print/billing/register?${params.toString()}`,
        cookies: req.cookies.getAll(),
        workspaceId: ctx.workspaceId,
      });
      return new Response(Buffer.from(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${base}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return new Response(Buffer.from(buildRegisterExcel(loaded.rows, loaded.meta, todayIst())), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${base}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof PdfUnavailableError) return billingError(e.message, 503);
    return billingFailure(e, "make the report");
  }
}
