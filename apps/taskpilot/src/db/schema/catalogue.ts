import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const catalogueItems = pgTable(
  "catalogue_items",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id"),
    name: text("name").notNull(),
    type: text("type").notNull().default("product"),
    sku: text("sku"),
    hsn: text("hsn"),
    primaryUnit: text("primary_unit").default("PCS"),
    sellingPrice: text("selling_price"),
    sellingPriceTaxMode: text("selling_price_tax_mode").default("without"),
    taxRate: text("tax_rate").default("18%"),
    purchasePrice: text("purchase_price"),
    purchasePriceTaxMode: text("purchase_price_tax_mode").default("without"),
    barcode: text("barcode"),
    category: text("category"),
    description: text("description"),
    media: jsonb("media").default([]),
    serviceDuration: text("service_duration"),
    serviceLocation: text("service_location"),
    serviceIncludes: text("service_includes"),
    serviceArea: text("service_area"),
    serviceAvailability: text("service_availability"),
    serviceCancellation: text("service_cancellation"),
    taxableValue: text("taxable_value"),
    tax: text("tax"),
    invoiceValue: text("invoice_value"),
    total: text("total"),
    discount: text("discount"),
    discountMode: text("discount_mode").default("percentage"),
    lowStockAlert: text("low_stock_alert"),
    showInOnlineStore: boolean("show_in_online_store").notNull().default(true),
    notForSale: boolean("not_for_sale").notNull().default(false),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_catalogue_items_org").on(t.orgId),
    index("idx_catalogue_items_workspace").on(t.workspaceId),
    index("idx_catalogue_items_category").on(t.category),
    index("idx_catalogue_items_deleted_at").on(t.deletedAt),
  ]
);

export const catalogueStockEntries = pgTable(
  "catalogue_stock_entries",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    itemId: uuid("item_id").notNull(),
    quantity: integer("quantity").notNull(),
    direction: text("direction").notNull().default("in"),
    reason: text("reason").notNull(),
    referenceDoc: text("reference_doc"),
    actorUserId: uuid("actor_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_catalogue_stock_org").on(t.orgId),
    index("idx_catalogue_stock_item").on(t.itemId),
    index("idx_catalogue_stock_created_at").on(t.createdAt),
  ]
);
