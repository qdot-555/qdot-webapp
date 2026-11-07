/**
 * Open the one draft invoice a shop order gets. A second call finds the first
 * draft, by the id kept on the order and by the order id kept on the invoice;
 * two calls at once are settled by the unique index on that order id.
 */

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { billingDocuments, catalogueEntries, customers, marketplaceOrders } from "@/db/schema";
import { formatPaise, toPaise } from "./calc";
import {
  OrderInvoiceError,
  orderDraftInput,
  parseDeliveryAddress,
  parseOrderLines,
  type CatalogueRate,
} from "./marketplace";
import { BillingInputError } from "./numbering";
import { loadBillingSettings } from "./read";
import { createDocument, loadCompany, type BillingContext } from "./server";
import { todayIst } from "./types";

async function invoiceForOrder(ctx: BillingContext, orderId: string) {
  const [doc] = await db
    .select({ id: billingDocuments.id })
    .from(billingDocuments)
    .where(and(eq(billingDocuments.orgId, ctx.orgId), eq(billingDocuments.sourceOrderId, orderId)))
    .limit(1);
  return doc?.id ?? null;
}

async function linkOrder(orderId: string, orgId: string, documentId: string) {
  await db
    .update(marketplaceOrders)
    .set({ billingDocumentId: documentId, updatedAt: new Date() })
    .where(and(eq(marketplaceOrders.id, orderId), eq(marketplaceOrders.orgId, orgId)));
}

/** A customer in this workspace with the buyer's phone and a GSTIN, to bill a registered buyer. */
async function registeredCustomerByPhone(workspaceId: string, phone: string) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return null;
  const [c] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.workspaceId, workspaceId),
        isNull(customers.removedAt),
        sql`COALESCE(${customers.gstin}, '') <> ''`,
        or(
          sql`right(regexp_replace(COALESCE(${customers.phoneNumber}, ''), '\\D', '', 'g'), 10) = ${digits}`,
          sql`right(regexp_replace(COALESCE(${customers.companyPhone}, ''), '\\D', '', 'g'), 10) = ${digits}`
        )
      )
    )
    .limit(1);
  return c?.id ?? null;
}

function isUniqueViolation(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}

/** The draft invoice for an order: the one already opened, or a new one. */
export async function openOrderInvoice(
  ctx: BillingContext,
  orderId: string
): Promise<{ id: string; created: boolean }> {
  const [order] = await db
    .select()
    .from(marketplaceOrders)
    .where(and(eq(marketplaceOrders.id, orderId), eq(marketplaceOrders.orgId, ctx.orgId)))
    .limit(1);
  if (!order) throw new BillingInputError("That order was not found in this organization.");
  if (order.status === "cancelled") throw new BillingInputError("A cancelled order cannot start an invoice.");
  // Priced from the order's workspace catalogue and billed in the caller's, so
  // the two must be the same one.
  if (order.workspaceId && order.workspaceId !== ctx.workspaceId) {
    throw new BillingInputError("This order belongs to another workspace. Switch to it to invoice the order.");
  }

  const existing = await invoiceForOrder(ctx, orderId);
  if (existing) {
    if (order.billingDocumentId !== existing) await linkOrder(orderId, ctx.orgId, existing);
    return { id: existing, created: false };
  }

  try {
    const lines = parseOrderLines(order.lines);
    const address = parseDeliveryAddress(order.deliveryAddress);
    const workspaceId = order.workspaceId ?? ctx.workspaceId;
    const itemIds = [...new Set(lines.map((l) => l.itemId))];
    const [settings, company, rows, customerId] = await Promise.all([
      loadBillingSettings(ctx.orgId),
      loadCompany(ctx.orgId),
      db
        .select({
          id: catalogueEntries.id,
          name: catalogueEntries.name,
          hsn: catalogueEntries.hsn,
          unit: catalogueEntries.unit,
          taxRate: catalogueEntries.taxRate,
          sellingPrice: catalogueEntries.sellingPrice,
          priceIncludesTax: catalogueEntries.priceIncludesTax,
        })
        .from(catalogueEntries)
        .where(and(eq(catalogueEntries.workspaceId, workspaceId), inArray(catalogueEntries.id, itemIds))),
      registeredCustomerByPhone(ctx.workspaceId, address.phone),
    ]);
    const catalogue = new Map<string, CatalogueRate>(rows.map((r) => [r.id, r]));
    const { input, buyer } = orderDraftInput({
      orderId,
      lines,
      address,
      catalogue,
      settings,
      gstStatus: company.gstStatus,
      today: todayIst(),
      customerId,
    });
    const id = await createDocument(ctx, "invoice", input, {
      buyer,
      sourceOrder: { id: orderId, total: formatPaise(toPaise(order.totalAmount)) },
    });
    await linkOrder(orderId, ctx.orgId, id);
    return { id, created: true };
  } catch (e) {
    if (e instanceof OrderInvoiceError) throw new BillingInputError(e.message);
    // Opened by another request a moment ago: that draft is the one.
    if (isUniqueViolation(e)) {
      const raced = await invoiceForOrder(ctx, orderId);
      if (raced) {
        await linkOrder(orderId, ctx.orgId, raced);
        return { id: raced, created: false };
      }
    }
    throw e;
  }
}
