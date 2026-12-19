import type { NextRequest } from "next/server";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { billingDocuments } from "@/db/schema";
import { parseCopies } from "@/components/billing/templates/model";
import { billingError, billingFailure, requireBillingContext } from "@/lib/billing/server";
import { PdfUnavailableError, renderPdf } from "@/lib/billing/pdf";
import { renderPdfBatch, unavailableReason } from "@/lib/billing/pdf-batch";
import { dmy } from "@/lib/billing/report/register-model";
import { documentFileName, todayIst, type BillingDocType } from "@/lib/billing/types";
import { createZip, type ZipEntry } from "@/lib/zip";

export const runtime = "nodejs";
/** Fifty bills, two at a time. */
export const maxDuration = 300;

/** As many as one request can print in time. */
export const MAX_BULK_PDFS = 50;

const bodySchema = z.object({
  ids: z
    .array(z.string().uuid())
    .min(1, "Pick at least one document.")
    .max(MAX_BULK_PDFS, `Pick up to ${MAX_BULK_PDFS} at a time.`),
  copies: z.array(z.string()).optional(),
});

const ZIP_LABEL: Record<BillingDocType, string> = {
  invoice: "Invoices",
  quotation: "Quotations",
  credit_note: "Credit notes",
  debit_note: "Debit notes",
  delivery_challan: "Delivery challans",
};

/**
 * POST /api/billing/documents/bulk-pdf  { ids: [...], copies?: ["original", "transport", "supplier"] }
 *
 * The chosen documents' PDFs in one ZIP, oldest first, each named by its
 * number. Drafts have no number yet and are left out. A bill that cannot be
 * printed is named in "Read me.txt" and the rest still download.
 */
export async function POST(req: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  const ids = [...new Set(parsed.data.ids)];
  const copies = parseCopies(parsed.data.copies?.join(",") ?? null);
  const query = copies.length > 0 ? `?copies=${copies.join(",")}` : "";

  try {
    const docs = await db
      .select({ id: billingDocuments.id, number: billingDocuments.number, docType: billingDocuments.docType })
      .from(billingDocuments)
      .where(
        and(
          eq(billingDocuments.workspaceId, ctx.workspaceId),
          inArray(billingDocuments.id, ids),
          ne(billingDocuments.status, "draft")
        )
      )
      .orderBy(asc(billingDocuments.issueDate), asc(billingDocuments.sequence));
    if (docs.length === 0) return billingError("None of these can be downloaded. Drafts have no PDF until they are issued.", 400);

    const cookies = req.cookies.getAll();
    const batch = await renderPdfBatch(
      docs,
      (d) => renderPdf({ path: `/print/billing/${d.id}${query}`, cookies, workspaceId: ctx.workspaceId }),
      (e) => e instanceof PdfUnavailableError
    );
    if (batch.unavailable) return billingError(unavailableReason(batch.unavailable), 503);

    const entries: ZipEntry[] = [];
    docs.forEach((d, i) => {
      const pdf = batch.pdfs[i];
      if (pdf) entries.push({ name: `${documentFileName(d.number)}.pdf`, data: pdf });
    });
    const notes = batch.failed.map((n) => `${n}: the PDF could not be made. Download it from its page.`);
    const skipped = ids.length - docs.length;
    if (skipped > 0) {
      notes.push(
        `${skipped} document${skipped === 1 ? " was" : "s were"} left out: drafts have no PDF until they are issued, and deleted documents cannot be downloaded.`
      );
    }
    if (notes.length > 0) entries.push({ name: "Read me.txt", data: notes.join("\r\n") + "\r\n" });

    const fileName = `${ZIP_LABEL[docs[0].docType as BillingDocType]} ${dmy(todayIst())}.zip`;
    return new Response(Buffer.from(createZip(entries)), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return billingFailure(e, "download the PDFs");
  }
}
