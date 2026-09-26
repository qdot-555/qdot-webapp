import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { billingDocuments } from "@/db/schema";
import {
  billingError,
  billingFailure,
  finalizeDraft,
  isUuid,
  findDocumentRow,
  requireBillingContext,
} from "@/lib/billing/server";

type RouteContext = { params: Promise<{ id: string }> };

const actionSchema = z.object({ action: z.enum(["cancel", "decline", "reopen", "issue", "discard"]) });

/**
 * POST /api/billing/documents/[id]/actions  { action }
 *
 * - cancel: owners and admins; an invoice must have no payments left on it.
 *   The number stays used, so the sequence has no silent gaps. An invoice
 *   converted from a quotation sets that quotation back to open.
 * - decline / reopen: quotations only, anyone who can edit.
 * - issue: give a draft its number. discard: delete a draft, which has no
 *   number to leave a gap with.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return billingError("Unknown action.", 400);
  const { action } = parsed.data;

  try {
    const doc = await findDocumentRow(ctx, id);
    if (!doc) return billingError("Document not found.", 404);

    if (action === "issue" || action === "discard") {
      if (!ctx.canEdit) return billingError("Viewers cannot change documents.", 403);
      if (action === "issue") {
        const number = await finalizeDraft(ctx, id);
        return NextResponse.json({ ok: true, status: doc.docType === "invoice" ? "active" : "open", number });
      }
      const removed = await db
        .delete(billingDocuments)
        .where(
          and(
            eq(billingDocuments.id, id),
            eq(billingDocuments.workspaceId, ctx.workspaceId),
            eq(billingDocuments.status, "draft")
          )
        )
        .returning({ id: billingDocuments.id });
      if (removed.length === 0) return billingError("Only a draft can be discarded.", 409);
      return NextResponse.json({ ok: true, status: "discarded" });
    }

    let next: string;
    let from: string[];
    if (action === "cancel") {
      if (!ctx.canManage) return billingError("Only owners and admins can cancel documents.", 403);
      if (doc.docType === "invoice" && Number(doc.amountPaid) > 0) {
        return billingError("Delete the payments on this invoice before cancelling it.", 400);
      }
      next = "cancelled";
      from = doc.docType === "invoice" ? ["active"] : ["open", "declined"];
    } else {
      if (!ctx.canEdit) return billingError("Viewers cannot change documents.", 403);
      if (doc.docType !== "quotation") return billingError("Only quotations can be declined or reopened.", 400);
      next = action === "decline" ? "declined" : "open";
      from = action === "decline" ? ["open"] : ["declined"];
    }

    // The status check is in the update itself, so a payment recorded a moment
    // ago cannot slip past it.
    const conditions = [
      eq(billingDocuments.id, id),
      eq(billingDocuments.workspaceId, ctx.workspaceId),
      inArray(billingDocuments.status, from),
    ];
    if (action === "cancel" && doc.docType === "invoice") {
      conditions.push(eq(billingDocuments.amountPaid, "0"));
    }
    // Cancelling an invoice made from a quotation hands the quotation back: it
    // reopens so it can be converted again. The cancelled invoice keeps its
    // link, for the record; lookups of "the invoice made from this quotation"
    // skip cancelled ones, so the two never both claim it.
    const releasesQuotation = action === "cancel" && doc.docType === "invoice" && !!doc.sourceDocumentId;
    const updated = await db.transaction(async (tx) => {
      const rows = await tx
        .update(billingDocuments)
        .set({
          status: next,
          cancelledAt: next === "cancelled" ? new Date() : null,
          updatedAt: new Date(),
          updatedByUserId: ctx.userId,
        })
        .where(and(...conditions))
        .returning({ id: billingDocuments.id });
      if (rows.length > 0 && releasesQuotation && doc.sourceDocumentId) {
        await tx
          .update(billingDocuments)
          .set({ status: "open", updatedAt: new Date(), updatedByUserId: ctx.userId })
          .where(
            and(
              eq(billingDocuments.id, doc.sourceDocumentId),
              eq(billingDocuments.workspaceId, ctx.workspaceId),
              eq(billingDocuments.docType, "quotation"),
              eq(billingDocuments.status, "converted")
            )
          );
      }
      return rows;
    });

    if (updated.length === 0) {
      return billingError(`This document is ${doc.status} and cannot be changed that way.`, 409);
    }
    return NextResponse.json({ ok: true, status: next });
  } catch (e) {
    return billingFailure(e, "update the document");
  }
}
