import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export const marketplaceOrders = pgTable(
  "marketplace_orders",
  {
    id: text("id").primaryKey(),
    orgId: uuid("org_id").notNull(),
    /** The workspace whose catalogue the order was placed from. */
    workspaceId: uuid("workspace_id"),
    buyerUserId: uuid("buyer_user_id").notNull(),
    status: text("status").notNull().default("placed"),
    subtotal: text("subtotal").notNull(),
    taxAmount: text("tax_amount").notNull().default("0.00"),
    totalAmount: text("total_amount").notNull(),
    deliveryAddress: jsonb("delivery_address").notNull(),
    paymentChoice: jsonb("payment_choice").notNull(),
    lines: jsonb("lines").notNull().default([]),
    cancelReason: text("cancel_reason"),
    /** The invoice opened from this order, draft or issued. */
    billingDocumentId: uuid("billing_document_id"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_marketplace_orders_org").on(t.orgId),
    index("idx_marketplace_orders_buyer").on(t.buyerUserId),
    index("idx_marketplace_orders_status").on(t.status),
    index("idx_marketplace_orders_placed_at").on(t.placedAt),
  ]
);
