import { NextRequest, NextResponse } from "next/server";
import {
  billingError,
  billingFailure,
  isUuid,
  createDocument,
  loadBillingSettings,
  loadDocument,
  requireBillingContext,
} from "@/lib/billing/server";
import { findDocumentRow } from "@/lib/billing/read";
import { addDays, todayIst } from "@/lib/billing/types";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/billing/documents/[id]/convert
 *
 * Turn an open quotation into an invoice dated today, with the same customer
 * and lines. Prices are recomputed against today's company details.
 */
export async function POST(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot create invoices.", 403);
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  try {
    // Taken before the copy is read, as issuing a draft does: a save in
    // between shows as a newer `updatedAt` and the claim refuses it.
    const readAt = (await findDocumentRow(ctx, id))?.updatedAt;
    const quotation = await loadDocument(ctx, id);
    if (!quotation || !readAt || quotation.docType !== "quotation") {
      return billingError("Quotation not found.", 404);
    }
    if (quotation.status !== "open") {
      return billingError("Only an open quotation can be converted to an invoice.", 400);
    }
    if (!quotation.customerId || !quotation.placeOfSupply) {
      return billingError("This quotation has no customer. Edit it before converting.", 400);
    }

    const settings = await loadBillingSettings(ctx.orgId);
    const issueDate = todayIst();
    const invoiceId = await createDocument(
      ctx,
      "invoice",
      {
        customerId: quotation.customerId,
        issueDate,
        dueDate: addDays(issueDate, settings.defaultDueDays),
        placeOfSupply: quotation.placeOfSupply,
        reference: quotation.reference ?? quotation.number,
        notes: quotation.notes,
        terms: quotation.terms ?? (settings.terms || null),
        lines: quotation.lines.map((l) => ({
          itemId: l.itemId,
          name: l.name,
          description: l.description,
          hsn: l.hsn,
          unit: l.unit,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          priceIncludesTax: l.priceIncludesTax,
          discountPercent: l.discountPercent,
          taxRate: l.taxRate,
        })),
        charges: quotation.charges.map((c) => ({ name: c.name, amount: c.amount, taxRate: String(Number(c.taxRate)) })),
        extraDiscount: quotation.extraDiscount,
        transport: quotation.transport,
        customNumber: null,
      },
      { id: quotation.id, readAt }
    );
    return NextResponse.json({ ok: true, id: invoiceId }, { status: 201 });
  } catch (e) {
    return billingFailure(e, "convert the quotation");
  }
}
