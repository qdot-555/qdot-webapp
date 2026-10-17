import type { NextRequest } from "next/server";
import { parseCopies } from "@/components/billing/templates/model";
import { billingError, billingFailure, findDocumentRow, isUuid, requireBillingContext } from "@/lib/billing/server";
import { PdfUnavailableError, renderPdf } from "@/lib/billing/pdf";
import { documentFileName } from "@/lib/billing/types";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/billing/documents/[id]/pdf?copies=original,transport — the
 * document as a PDF file, in the copies asked for.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  try {
    const doc = await findDocumentRow(ctx, id);
    if (!doc) return billingError("Document not found.", 404);

    const copies = parseCopies(req.nextUrl.searchParams.get("copies"));
    const query = copies.length > 0 ? `?copies=${copies.join(",")}` : "";
    const pdf = await renderPdf({ path: `/print/billing/${id}${query}`, cookies: req.cookies.getAll(),
      workspaceId: ctx.workspaceId,
    });

    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${documentFileName(doc.number)}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof PdfUnavailableError) return billingError(e.message, 503);
    return billingFailure(e, "make the PDF");
  }
}
