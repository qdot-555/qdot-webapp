import type { NextRequest } from "next/server";
import { billingError, billingFailure, isUuid, requireBillingContext } from "@/lib/billing/server";
import { documentFileName } from "@/lib/billing/types";
import {
  buildEInvoiceJson,
  buildEInvoiceXml,
  buildGstr1Excel,
  buildGstr1Register,
  gstr1Json,
  GstExportError,
} from "@/lib/billing/gst-export";
import { loadExportDocument } from "@/lib/billing/gst-export/server";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/billing/documents/[id]/export?format=json|excel|xml&kind=einvoice|gstr1
 *
 * Exports a single issued document in a Government of India GST compliant format:
 * - json (e-invoice FORM GST INV-01 by default, or GSTR-1 payload if kind=gstr1)
 * - excel (official GST Returns Offline Tool compatible workbook)
 * - xml (standard FORM GST INV-01 XML)
 */
/** The builder's warnings, for the download to show: the file is still made. */
function warningHeader(issues: { level: string; message: string }[]): Record<string, string> {
  const warnings = issues.filter((i) => i.level === "warning").map((i) => i.message);
  return warnings.length ? { "X-Export-Warnings": encodeURIComponent(JSON.stringify(warnings)) } : {};
}

export async function GET(req: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const doc = await loadExportDocument(ctx, id);
  if (!doc) return billingError("Document not found.", 404);

  const searchParams = req.nextUrl.searchParams;
  const format = (searchParams.get("format") ?? "json").toLowerCase();
  const kind = (searchParams.get("kind") ?? (format === "json" ? "einvoice" : "gstr1")).toLowerCase();

  try {
    if (doc.status === "draft") {
      return billingError("Draft documents must be issued before exporting for GST.", 400);
    }
    if (doc.docType === "quotation") {
      return billingError("Quotations cannot be exported as GST tax documents.", 400);
    }
    if (doc.docType === "delivery_challan") {
      return billingError(
        "A delivery challan is not a tax invoice: it is not e-invoiced and has no row in GSTR-1's supply tables. It is only counted under Documents issued (Table 13), and goods over ₹50,000 move with an e-way bill.",
        400
      );
    }

    const baseFileName = documentFileName(doc.number);

    // 1. JSON Export
    if (format === "json") {
      if (kind === "gstr1") {
        const { register } = buildGstr1Register([doc], {
          gstin: doc.seller.gstin ?? "",
          fp: doc.issueDate.slice(5, 7) + doc.issueDate.slice(0, 4),
          single: true,
        });
        const json = JSON.stringify(gstr1Json(register), null, 2);
        return new Response(json, {
          headers: {
            "Content-Type": "application/json",
            "Content-Disposition": `attachment; filename="${baseFileName}-gstr1.json"`,
            "Cache-Control": "private, no-store",
          },
        });
      }

      // Default: e-Invoice INV-01 JSON
      const { json, issues } = buildEInvoiceJson(doc);
      return new Response(json, {
        headers: {
          ...warningHeader(issues),
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${baseFileName}-einvoice.json"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // 2. Excel Export (GSTR-1 Offline Tool format)
    if (format === "excel" || format === "xlsx") {
      const { register } = buildGstr1Register([doc], {
        gstin: doc.seller.gstin ?? "",
        fp: doc.issueDate.slice(5, 7) + doc.issueDate.slice(0, 4),
        single: true,
      });
      const excelBuffer = buildGstr1Excel(register);
      return new Response(Buffer.from(excelBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${baseFileName}-gst.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // 3. XML Export (FORM GST INV-01 XML)
    if (format === "xml") {
      const { xml, issues } = buildEInvoiceXml(doc);
      return new Response(xml, {
        headers: {
          ...warningHeader(issues),
          "Content-Type": "application/xml; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFileName}-gst.xml"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return billingError("Invalid export format. Supported formats: json, excel, xml.", 400);
  } catch (e) {
    if (e instanceof GstExportError) {
      return billingError(e.message, 400);
    }
    return billingFailure(e, "export the document");
  }
}
