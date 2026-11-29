import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { billingDocuments, marketplaceOrders } from "@/db/schema";
import {
  billingError,
  BillingInputError,
  billingFailure,
  finalizeDraft,
  isUuid,
  findDocumentRow,
  requireBillingContext,
} from "@/lib/billing/server";
import { challanStatusWithout, readDelivery, type ChallanDelivery } from "@/lib/billing/challan";
import { creditRoom } from "@/lib/billing/notes";
import { hasIssuedNotes, refreshNetAdjustment } from "@/lib/billing/notes-server";
import { isIsoDate } from "@/lib/billing/validation";
import { isNote, issuedStatus, todayIst, type BillingDocType } from "@/lib/billing/types";

type RouteContext = { params: Promise<{ id: string }> };

const actionSchema = z.object({
  action: z.enum(["cancel", "decline", "reopen", "issue", "discard", "deliver", "return"]),
  /** deliver / return: the day it happened; today when left out. */
  date: z.string().refine(isIsoDate, "Enter a valid date").optional(),
  /** deliver: who signed for the goods. */
  receivedBy: z.string().trim().max(120, "Use 120 characters or less").optional(),
  /** return: what came back, or why. */
  note: z.string().trim().max(500, "Use 500 characters or less").optional(),
});

type DocRow = NonNullable<Awaited<ReturnType<typeof findDocumentRow>>>;
type Ctx = { userId: string; workspaceId: string };

/**
 * deliver, return and reopen on a delivery challan: move its status and keep
 * what happened in `delivery`. The update only lands on the copy that was
 * read (same status, same `updatedAt`), so two people acting at once, or a
 * conversion at the same moment, cannot overwrite each other's record.
 */
async function challanStep(
  ctx: Ctx,
  doc: DocRow,
  action: "deliver" | "return" | "reopen",
  body: { date?: string; receivedBy?: string; note?: string }
) {
  const delivery = readDelivery(doc.delivery);
  const today = todayIst();
  const date = body.date ?? today;
  let from: string[];
  let next: string;
  let record: ChallanDelivery;
  if (action === "deliver") {
    from = ["open"];
    next = "delivered";
    if (date < doc.issueDate) return billingError("The goods cannot be delivered before the challan date.", 400);
    if (date > today) return billingError("The delivery date cannot be in the future.", 400);
    record = { ...delivery, deliveredOn: date, receivedBy: body.receivedBy || null };
  } else if (action === "return") {
    if (!doc.returnable) {
      return billingError("This challan is not returnable. Edit it and mark it returnable first.", 400);
    }
    from = ["open", "delivered"];
    next = "returned";
    if (date < (delivery.deliveredOn ?? doc.issueDate)) {
      return billingError("The goods cannot come back before they went out.", 400);
    }
    if (date > today) return billingError("The return date cannot be in the future.", 400);
    record = { ...delivery, returnedOn: date, returnNote: body.note || null };
  } else if (doc.status === "returned") {
    from = ["returned"];
    record = { ...delivery, returnedOn: null, returnNote: null };
    next = challanStatusWithout(record);
  } else {
    from = ["delivered"];
    next = "open";
    record = { ...delivery, deliveredOn: null, receivedBy: null };
  }

  const rows = await db
    .update(billingDocuments)
    .set({ status: next, delivery: record, updatedAt: new Date(), updatedByUserId: ctx.userId })
    .where(
      and(
        eq(billingDocuments.id, doc.id),
        eq(billingDocuments.workspaceId, ctx.workspaceId),
        inArray(billingDocuments.status, from),
        // Postgres keeps microseconds; the copy read came back in milliseconds.
        sql`date_trunc('milliseconds', ${billingDocuments.updatedAt}) = ${doc.updatedAt.toISOString()}::timestamptz`
      )
    )
    .returning({ id: billingDocuments.id });
  if (rows.length === 0) {
    return billingError("This challan was changed while you were updating it. Reload it and try again.", 409);
  }
  return NextResponse.json({ ok: true, status: next });
}

/**
 * POST /api/billing/documents/[id]/actions  { action }
 *
 * - cancel: owners and admins; an invoice must have no payments and no
 *   issued credit or debit notes left on it. The number stays used, so the
 *   sequence has no silent gaps. An invoice converted from a quotation sets
 *   that quotation back to open. Cancelling a note gives its invoice back the
 *   value the note moved.
 * - decline / reopen: quotations, anyone who can edit.
 * - deliver { date?, receivedBy? } / return { date?, note? } / reopen:
 *   delivery challans, anyone who can edit. Reopen undoes the last step: a
 *   return, or a delivery. Only a returnable challan can be marked returned.
 * - issue: give a draft its number. discard: delete a draft, which has no
 *   number to leave a gap with.
 *
 * Cancelling an invoice made from a quotation or a challan hands that
 * document back: the quotation reopens, the challan goes back to delivered
 * (or open, if it was never marked delivered).
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  const { id } = await context.params;
  if (!isUuid(id)) return billingError("Document not found.", 404);

  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return billingError(issue?.path[0] === "action" || !issue ? "Unknown action." : issue.message, 400);
  }
  const { action } = parsed.data;

  try {
    const doc = await findDocumentRow(ctx, id);
    if (!doc) return billingError("Document not found.", 404);

    if (action === "issue" || action === "discard") {
      if (!ctx.canEdit) return billingError("Viewers cannot change documents.", 403);
      if (action === "issue") {
        const number = await finalizeDraft(ctx, id);
        return NextResponse.json({ ok: true, status: issuedStatus(doc.docType as BillingDocType), number });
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
      // A draft opened from a shop order: the order can start a new one.
      await db
        .update(marketplaceOrders)
        .set({ billingDocumentId: null, updatedAt: new Date() })
        .where(and(eq(marketplaceOrders.orgId, ctx.orgId), eq(marketplaceOrders.billingDocumentId, id)));
      return NextResponse.json({ ok: true, status: "discarded" });
    }

    const challan = doc.docType === "delivery_challan";
    if (action === "deliver" || action === "return" || (action === "reopen" && challan)) {
      if (!ctx.canEdit) return billingError("Viewers cannot change documents.", 403);
      if (!challan) return billingError("Only delivery challans are delivered or returned.", 400);
      return await challanStep(ctx, doc, action, parsed.data);
    }

    let next: string;
    let from: string[];
    if (action === "cancel") {
      if (!ctx.canManage) return billingError("Only owners and admins can cancel documents.", 403);
      if (doc.docType === "invoice" && Number(doc.amountPaid) > 0) {
        return billingError("Delete the payments on this invoice before cancelling it.", 400);
      }
      if (doc.docType === "invoice" && (await hasIssuedNotes(db, id))) {
        return billingError("Cancel the credit and debit notes on this invoice before cancelling it.", 400);
      }
      next = "cancelled";
      from =
        doc.docType === "quotation"
          ? ["open", "declined"]
          : challan
            ? ["open", "delivered", "returned"]
            : ["active"];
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
    // Cancelling an invoice made from a quotation or challan hands it back, so
    // it can be converted again. The cancelled invoice keeps its link, for the
    // record; lookups of "the invoice made from this document" skip cancelled
    // ones, so the two never both claim it.
    const releasesSource = action === "cancel" && doc.docType === "invoice" && !!doc.sourceDocumentId;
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
      // Seen again under the row lock: a note issued since the check above wins.
      if (rows.length > 0 && action === "cancel" && doc.docType === "invoice" && (await hasIssuedNotes(tx, id))) {
        throw new BillingInputError("Cancel the credit and debit notes on this invoice before cancelling it.");
      }
      const adjusted = isNote(doc.docType as BillingDocType) ? doc.adjustsDocumentId : null;
      if (rows.length > 0 && adjusted) {
        const [invoice] = await tx
          .select({ total: billingDocuments.total, number: billingDocuments.number })
          .from(billingDocuments)
          .where(eq(billingDocuments.id, adjusted))
          .for("update")
          .limit(1);
        const others = await tx
          .select({ docType: billingDocuments.docType, total: billingDocuments.total })
          .from(billingDocuments)
          .where(and(eq(billingDocuments.adjustsDocumentId, adjusted), eq(billingDocuments.status, "active")));
        if (invoice && creditRoom(invoice.total, others) < 0) {
          throw new BillingInputError(
            `Without this debit note, the credit notes on ${invoice.number} come to more than the invoice. Cancel a credit note first.`
          );
        }
        await refreshNetAdjustment(tx, adjusted);
      }
      if (rows.length > 0 && releasesSource && doc.sourceDocumentId) {
        // A challan goes back to delivered when it had been, else to open; a quotation to open.
        const back = sql`CASE WHEN ${billingDocuments.docType} = 'delivery_challan' AND ${billingDocuments.delivery}->>'deliveredOn' IS NOT NULL THEN 'delivered' ELSE 'open' END`;
        await tx
          .update(billingDocuments)
          .set({ status: back, updatedAt: new Date(), updatedByUserId: ctx.userId })
          .where(
            and(
              eq(billingDocuments.id, doc.sourceDocumentId),
              eq(billingDocuments.workspaceId, ctx.workspaceId),
              inArray(billingDocuments.docType, ["quotation", "delivery_challan"]),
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
