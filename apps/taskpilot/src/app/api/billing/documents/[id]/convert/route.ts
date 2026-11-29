import { NextRequest, NextResponse } from "next/server";
import {
  billingError,
  billingFailure,
  isUuid,
  createDocument,
  inputFromDocument,
  loadBillingSettings,
  loadDocument,
  requireBillingContext,
} from "@/lib/billing/server";
import { findDocumentRow } from "@/lib/billing/read";
import { CHALLAN_LIVE_STATUSES, challanInfo } from "@/lib/billing/challan";
import { addDays, todayIst } from "@/lib/billing/types";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/billing/documents/[id]/convert
 *
 * Turn an open quotation, or an open or delivered delivery challan whose
 * purpose ends in a sale (on approval, liquid gas, others), into an invoice
 * dated today, with the same customer and lines. Prices are recomputed against
 * today's company details. A challan's ship-to and transport details go with
 * it: the invoice records the same movement of goods.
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
    const source = await loadDocument(ctx, id);
    if (!source || !readAt || (source.docType !== "quotation" && source.docType !== "delivery_challan")) {
      return billingError("Quotation or delivery challan not found.", 404);
    }
    const challan = source.docType === "delivery_challan";
    const from: string[] = challan ? [...CHALLAN_LIVE_STATUSES] : ["open"];
    if (!from.includes(source.status)) {
      return billingError(
        challan
          ? "Only an open or delivered delivery challan can be converted to an invoice."
          : "Only an open quotation can be converted to an invoice.",
        400
      );
    }
    if (challan && !challanInfo(source.challanType).invoiceable) {
      return billingError(
        `A ${challanInfo(source.challanType).label.toLowerCase()} challan is not a sale, so it is not converted to an invoice.`,
        400
      );
    }
    if (!source.customerId || !source.placeOfSupply) {
      return billingError(
        challan
          ? "This challan has no customer. Edit it and pick the customer before converting."
          : "This quotation has no customer. Edit it before converting.",
        400
      );
    }

    const settings = await loadBillingSettings(ctx.orgId);
    const issueDate = todayIst();
    const invoiceId = await createDocument(
      ctx,
      "invoice",
      {
        ...inputFromDocument(source),
        // Numbered from the invoice series with its defaults, not the source's.
        prefixId: null,
        suffixId: null,
        // A challan may print without GST; the invoice for the sale charges it,
        // unless the business has no GSTIN and can only issue a bill of supply.
        supplyType: challan ? (source.seller.gstin ? "tax_invoice" : "bill_of_supply") : source.supplyType,
        challanType: null,
        returnable: false,
        issueDate,
        dueDate: addDays(issueDate, settings.defaultDueDays),
        reference: source.reference ?? source.number,
        terms: challan ? settings.terms || null : source.terms ?? (settings.terms || null),
      },
      { source: { id: source.id, readAt, docType: source.docType, from } }
    );
    return NextResponse.json({ ok: true, id: invoiceId }, { status: 201 });
  } catch (e) {
    return billingFailure(e, "convert the document to an invoice");
  }
}
