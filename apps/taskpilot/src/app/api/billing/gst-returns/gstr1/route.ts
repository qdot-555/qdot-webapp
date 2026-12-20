import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { formatPaise, toPaise } from "@/lib/billing/calc";
import { billingError, billingFailure, requireBillingContext } from "@/lib/billing/server";
import {
  buildGstr1Excel,
  buyerGstin,
  gstr1Json,
  GstExportError,
  invoiceSection,
  noteSection,
  type ExportDocument,
} from "@/lib/billing/gst-export";
import { gstr3bWithPurchases } from "@/lib/purchases/gstr3b-server";
import { loadPeriodReturn } from "@/lib/billing/gst-export/period-return";
import { buildPeriodZip } from "@/lib/billing/gst-export/period-zip";
import { gstr1FileBase, gstr1Summary } from "@/lib/billing/gst-export/summary";
import { PdfUnavailableError, renderPdf } from "@/lib/billing/pdf";

export const runtime = "nodejs";
/** The ZIP prints every bill of the period. */
export const maxDuration = 300;

/**
 * GET /api/billing/gst-returns/gstr1?period=YYYY-MM&months=1|3&gstin=…&format=summary|zip|json|excel
 *
 * GSTR-1 for a whole return period: a month, or a quarter (QRMP) starting in
 * April, July, October or January. Every issued invoice, credit note and debit
 * note dated in it under the GSTIN goes in one file, the way the portal wants a
 * return filed — not one document at a time.
 *
 * - summary: the tables and what each comes to, the documents, and anything to fix.
 * - json: the file for the portal's "Prepare offline → Upload".
 * - excel: the GST offline tool's workbook.
 * - zip: the month's filing folder: both, the GSTR-3B summary, and the PDF of every invoice and note.
 */
export async function GET(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const params = req.nextUrl.searchParams;
  const format = (params.get("format") ?? "summary").toLowerCase();
  if (!["summary", "zip", "json", "excel", "xlsx"].includes(format)) {
    return billingError("Supported formats: summary, zip, json, excel.", 400);
  }

  try {
    const loaded = await loadPeriodReturn(ctx, params);
    if ("error" in loaded) return billingError(loaded.error, 400);
    const { period, months, range, gstin, gstins, docs, ofGstin, register, issues } = loaded;
    const fileBase = gstr1FileBase(gstin, range.fp, months);

    if (format === "zip") {
      const cookies = req.cookies.getAll();
      const { fileName, zip } = await buildPeriodZip({
        register,
        gstr3b: await gstr3bWithPurchases(ctx.workspaceId, loaded),
        period,
        months,
        documents: ofGstin,
        renderPdf: (d) => renderPdf({ path: `/print/billing/${d.id}`, cookies, workspaceId: ctx.workspaceId }),
        isUnavailable: (e) => e instanceof PdfUnavailableError,
        severalGstins: gstins.length > 1,
      });
      return new Response(Buffer.from(zip), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="${fileName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (format === "json") {
      return new Response(JSON.stringify(gstr1Json(register), null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${fileBase}.json"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (format === "excel" || format === "xlsx") {
      return new Response(Buffer.from(buildGstr1Excel(register)), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // Documents in the period issued under another GSTIN, or with none: not in this return.
    const elsewhere = docs.length - ofGstin.length;
    const withoutGstin = docs.filter((d) => !d.seller.gstin?.trim()).length;
    const notes = [...issues];
    if (withoutGstin > 0) {
      notes.push({
        level: "info",
        message: `${withoutGstin} document${withoutGstin === 1 ? " was" : "s were"} issued without a GSTIN in this period, so ${withoutGstin === 1 ? "it is" : "they are"} not in GSTR-1.`,
      });
    }
    if (elsewhere - withoutGstin > 0) {
      const n = elsewhere - withoutGstin;
      notes.push({
        level: "info",
        message: `${n} document${n === 1 ? " was" : "s were"} issued under another GSTIN. Pick it above to see ${n === 1 ? "its" : "their"} return.`,
      });
    }

    // The table each document went to: its taxed lines' table, or nil when it has only nil-rated ones.
    const sectionOf = new Map<string, string>();
    for (const l of register.lines) {
      if (!sectionOf.has(l.number) || sectionOf.get(l.number) === "nil") sectionOf.set(l.number, l.section);
    }
    // A cancelled document is in no table; show it where it would have been.
    const wouldBe = (d: ExportDocument) => {
      const registeredBuyer = !!buyerGstin(d);
      if (d.docType === "invoice") return invoiceSection({ ...d, registeredBuyer });
      return noteSection(invoiceSection({ ...(d.adjusts ?? d), registeredBuyer }));
    };

    return NextResponse.json(
      {
        ok: true,
        period: { period, months, ...range },
        gstin,
        gstins,
        summary: gstr1Summary(register),
        // GSTR-3B from the same register, so the screen shows both returns from
        // one read, with what purchases put in 3.1(d) and table 4, as the
        // Excel and PDF downloads have it.
        gstr3b: await gstr3bWithPurchases(ctx.workspaceId, loaded),
        issues: notes,
        documents: ofGstin.map((d) => ({
          id: d.id,
          docType: d.docType,
          number: d.number,
          issueDate: d.issueDate,
          status: d.status,
          customer: d.customer.name,
          gstin: d.customer.gstin ?? null,
          section: d.status === "cancelled" ? wouldBe(d) : (sectionOf.get(d.number) ?? null),
          pos: d.placeOfSupply || null,
          taxable: d.taxableTotal,
          tax: formatPaise(toPaise(d.cgstTotal) + toPaise(d.sgstTotal) + toPaise(d.igstTotal) + toPaise(d.cessTotal)),
          total: d.total,
        })),
        hsn: [...register.hsnB2b.map((r) => ({ ...r, kind: "B2B" })), ...register.hsnB2c.map((r) => ({ ...r, kind: "B2C" }))],
        docIssue: register.docIssue,
        // B2CS and nil-rated supplies are filed as consolidated rows, not invoice by invoice.
        b2cs: register.b2cs,
        nil: register.nil,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    if (e instanceof GstExportError) return billingError(e.message, 400);
    return billingFailure(e, "prepare GSTR-1");
  }
}
