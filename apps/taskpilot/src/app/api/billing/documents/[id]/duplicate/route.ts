import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments } from "@/db/schema/billing";
import {
  billingError,
  billingFailure,
  createDocument,
  inputFromDocument,
  isUuid,
  loadBillingSettings,
  loadDocument,
  requireBillingContext,
} from "@/lib/billing/server";
import { addDays, todayIst } from "@/lib/billing/types";
import type { BillingDocumentInput } from "@/lib/billing/validation";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/billing/documents/[id]/duplicate
 *
 * Duplicate an existing invoice, quotation or delivery challan into a newly issued document
 * with the next sequence number (or a draft if the source itself was a draft),
 * dated today with preserved customer, lines, charges, extra discount, and terms.
 */
export async function POST(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot create documents.", 403);

  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  try {
    const doc = await loadDocument(ctx, id);
    if (!doc) {
      return billingError("Document not found.", 404);
    }

    if (doc.docType === "credit_note" || doc.docType === "debit_note") {
      return billingError("Credit and debit notes cannot be duplicated directly. Create them against an invoice.", 400);
    }

    const settings = await loadBillingSettings(ctx.orgId);
    const issueDate = todayIst();
    // A challan's return-by date keeps the gap it had; the others take today's defaults.
    const days =
      doc.docType === "invoice"
        ? settings.defaultDueDays
        : doc.docType === "delivery_challan" && doc.dueDate
          ? Math.round((Date.parse(doc.dueDate) - Date.parse(doc.issueDate)) / 86_400_000)
          : settings.quotationValidDays;
    const dueDate = addDays(issueDate, days);

    // If source was a draft, stay draft; if source was issued, issue immediately with next sequence number
    const isDraft = doc.status === "draft";

    const baseInput = inputFromDocument(doc);
    const input: BillingDocumentInput = {
      ...baseInput,
      draft: isDraft,
      customNumber: null,
      payment: null,
      adjustsDocumentId: null,
      noteReason: null,
      issueDate,
      dueDate: doc.dueDate ? dueDate : null,
      // Clear trip-specific vehicle, LR and e-way bill details
      transport: doc.transport
        ? {
            transporterName: doc.transport.transporterName ?? null,
            transporterId: doc.transport.transporterId ?? null,
            distanceKm: doc.transport.distanceKm ?? null,
            mode: doc.transport.mode ?? null,
            vehicleNumber: null,
            ewayBillNumber: null,
            ewayBillDate: null,
            transportDocNumber: null,
            transportDocDate: null,
          }
        : null,
    };

    const newId = await createDocument(ctx, doc.docType, input, { buyer: doc.customer });

    const [created] = await db
      .select({ number: billingDocuments.number })
      .from(billingDocuments)
      .where(eq(billingDocuments.id, newId));

    return NextResponse.json({ ok: true, id: newId, number: created?.number }, { status: 201 });
  } catch (e) {
    return billingFailure(e, "duplicate the document");
  }
}
