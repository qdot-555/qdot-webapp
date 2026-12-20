import { sql } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { vendors } from "./vendors";

/**
 * A bill received from a supplier, or a credit or debit note from one. Feeds
 * GSTR-3B's input tax credit (table 4) and inward reverse charge (3.1(d)).
 * Migration 0086; amounts in rupees.
 */
export const purchaseBills = pgTable(
  "purchase_bills",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    /** "bill" | "credit_note" | "debit_note" */
    kind: text("kind").notNull().default("bill"),
    /** "draft" | "active" | "cancelled" */
    status: text("status").notNull().default("active"),
    vendorId: uuid("vendor_id").references(() => vendors.id, { onDelete: "set null" }),
    /** The supplier as on the bill: `VendorSnapshot`. */
    vendor: jsonb("vendor").notNull(),
    billNumber: text("bill_number").notNull(),
    billDate: date("bill_date").notNull(),
    dueDate: date("due_date"),
    fy: text("fy").notNull(),
    /** Our GSTIN the bill was issued to. */
    gstin: text("gstin"),
    placeOfSupply: text("place_of_supply").notNull(),
    isInterstate: boolean("is_interstate").notNull(),
    reverseCharge: boolean("reverse_charge").notNull().default(false),
    /** "regular" | "import_goods" | "import_services" | "sez" */
    supplyType: text("supply_type").notNull().default("regular"),
    /** "eligible" | "blocked" | "not_claimed" */
    itc: text("itc").notNull().default("eligible"),
    /** MMYYYY: the return the credit is claimed in. */
    itcPeriod: text("itc_period").notNull(),
    adjustsBillId: uuid("adjusts_bill_id").references((): AnyPgColumn => purchaseBills.id, { onDelete: "set null" }),
    taxableTotal: numeric("taxable_total", { precision: 14, scale: 2 }).notNull().default("0"),
    cgstTotal: numeric("cgst_total", { precision: 14, scale: 2 }).notNull().default("0"),
    sgstTotal: numeric("sgst_total", { precision: 14, scale: 2 }).notNull().default("0"),
    igstTotal: numeric("igst_total", { precision: 14, scale: 2 }).notNull().default("0"),
    cessTotal: numeric("cess_total", { precision: 14, scale: 2 }).notNull().default("0"),
    roundOff: numeric("round_off", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    amountPaid: numeric("amount_paid", { precision: 14, scale: 2 }).notNull().default("0"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_purchase_bills_workspace_date").on(t.workspaceId, t.billDate),
    index("idx_purchase_bills_workspace_itc_period").on(t.workspaceId, t.itcPeriod),
    index("idx_purchase_bills_vendor").on(t.vendorId),
    // One bill number per supplier, kind and year; as in 0086_purchase_bills.sql.
    uniqueIndex("uq_purchase_bills_supplier_number")
      .on(
        t.workspaceId,
        t.kind,
        sql`upper(${t.billNumber})`,
        sql`coalesce(upper(${t.vendor}->>'gstin'), lower(${t.vendor}->>'name'))`,
        t.fy
      )
      .where(sql`${t.status} <> 'cancelled'`),
  ]
);

export const purchaseBillLines = pgTable(
  "purchase_bill_lines",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    billId: uuid("bill_id")
      .notNull()
      .references(() => purchaseBills.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    hsn: text("hsn"),
    unit: text("unit"),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull(),
    priceIncludesTax: boolean("price_includes_tax").notNull().default(false),
    discountPercent: numeric("discount_percent", { precision: 5, scale: 2 }).notNull().default("0"),
    discountAmount: numeric("discount_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    taxableValue: numeric("taxable_value", { precision: 14, scale: 2 }).notNull(),
    taxRate: numeric("tax_rate", { precision: 6, scale: 2 }).notNull().default("0"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 }).notNull().default("0"),
    cgst: numeric("cgst", { precision: 14, scale: 2 }).notNull().default("0"),
    sgst: numeric("sgst", { precision: 14, scale: 2 }).notNull().default("0"),
    igst: numeric("igst", { precision: 14, scale: 2 }).notNull().default("0"),
    cess: numeric("cess", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    /** "nil", "exempt" or "non_gst" for GSTR-3B table 5 (0092); null: from the rate. */
    gstTreatment: text("gst_treatment"),
  },
  (t) => [index("idx_purchase_bill_lines_bill").on(t.billId, t.position)]
);

export const purchasePayments = pgTable(
  "purchase_payments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    billId: uuid("bill_id")
      .notNull()
      .references(() => purchaseBills.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    paidOn: date("paid_on").notNull(),
    mode: text("mode").notNull(),
    reference: text("reference"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_purchase_payments_bill").on(t.billId),
    index("idx_purchase_payments_workspace_date").on(t.workspaceId, t.paidOn),
  ]
);
