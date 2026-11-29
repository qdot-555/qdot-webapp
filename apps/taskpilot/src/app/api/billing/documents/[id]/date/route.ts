import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, billingPayments } from "@/db/schema/billing";
import {
  billingError,
  billingFailure,
  isUuid,
  requireBillingContext,
} from "@/lib/billing/server";
import { fyOf } from "@/lib/billing/numbering";
import { readDelivery } from "@/lib/billing/challan";
import { z } from "zod";

type RouteContext = { params: Promise<{ id: string }> };

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");

const dateUpdateSchema = z
  .object({
    issueDate: isoDate,
    dueDate: z.union([isoDate, z.literal(""), z.null()]).optional(),
  })
  .refine((d) => !d.dueDate || d.dueDate >= d.issueDate, {
    message: "Due date cannot be before the issue date.",
    path: ["dueDate"],
  });

/**
 * PATCH /api/billing/documents/[id]/date
 *
 * Update the issue date and/or due date of an invoice or other billing document.
 * Performs all necessary accounting checks:
 * - Drafts: free to move between any dates
 * - Issued documents: date must stay within the document's assigned FY
 * - Invoices: issue date must not be after any recorded payments or active notes
 * - Notes: issue date must not be before the invoice it adjusts
 * - Delivery challans: issue date must not be after the goods were delivered or came back
 */
export async function PATCH(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot edit documents.", 403);

  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return billingError("Invalid JSON body.", 400);
  }

  const parsed = dateUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return billingError(parsed.error.issues[0]?.message ?? "Invalid date input.", 400);
  }

  const { issueDate, dueDate } = parsed.data;
  const cleanDueDate = dueDate ? dueDate : null;

  try {
    const [doc] = await db
      .select({
        id: billingDocuments.id,
        number: billingDocuments.number,
        docType: billingDocuments.docType,
        status: billingDocuments.status,
        fy: billingDocuments.fy,
        adjustsDocumentId: billingDocuments.adjustsDocumentId,
        delivery: billingDocuments.delivery,
      })
      .from(billingDocuments)
      .where(and(eq(billingDocuments.id, id), eq(billingDocuments.workspaceId, ctx.workspaceId)));

    if (!doc) {
      return billingError("Document not found.", 404);
    }

    if (doc.status === "cancelled") {
      return billingError("Cancelled documents cannot be edited.", 400);
    }

    const wasDraft = doc.status === "draft";

    if (!wasDraft) {
      // An issued document belongs to a specific financial year sequence
      if (fyOf(issueDate) !== doc.fy) {
        return billingError(
          `${doc.number} belongs to FY ${doc.fy}. Keep the date inside that year, or create a new document.`,
          400
        );
      }

      if (doc.docType === "invoice") {
        // Payment date check
        const [firstPayment] = await db
          .select({ paidOn: sql<string | null>`MIN(${billingPayments.paidOn})` })
          .from(billingPayments)
          .where(eq(billingPayments.documentId, id));

        if (firstPayment?.paidOn && issueDate > String(firstPayment.paidOn)) {
          return billingError(
            "A payment on this invoice is dated before the new invoice date. Change the date or the payment.",
            400
          );
        }

        // Active notes check
        const [firstNote] = await db
          .select({ issueDate: sql<string | null>`MIN(${billingDocuments.issueDate})` })
          .from(billingDocuments)
          .where(
            and(
              eq(billingDocuments.adjustsDocumentId, id),
              eq(billingDocuments.status, "active")
            )
          );

        if (firstNote?.issueDate && issueDate > String(firstNote.issueDate)) {
          return billingError(
            "A credit or debit note against this invoice is dated before the new invoice date.",
            400
          );
        }
      }

      if (doc.docType === "delivery_challan") {
        const { deliveredOn, returnedOn } = readDelivery(doc.delivery);
        const first = [deliveredOn, returnedOn].filter((d): d is string => !!d).sort()[0];
        if (first && issueDate > first) {
          return billingError("The goods were delivered or returned before the new challan date.", 400);
        }
      }

      if ((doc.docType === "credit_note" || doc.docType === "debit_note") && doc.adjustsDocumentId) {
        const [parent] = await db
          .select({ issueDate: billingDocuments.issueDate })
          .from(billingDocuments)
          .where(eq(billingDocuments.id, doc.adjustsDocumentId));

        if (parent && issueDate < String(parent.issueDate)) {
          return billingError("A note cannot be dated before the invoice it adjusts.", 400);
        }
      }
    }

    await db
      .update(billingDocuments)
      .set({
        issueDate,
        dueDate: cleanDueDate,
        updatedAt: new Date(),
        updatedByUserId: ctx.userId,
      })
      .where(eq(billingDocuments.id, id));

    return NextResponse.json({
      ok: true,
      id,
      issueDate,
      dueDate: cleanDueDate,
    });
  } catch (e) {
    return billingFailure(e, "update document date");
  }
}
