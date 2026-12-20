import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
  uniqueIndex,
  integer,
  numeric,
  date,
  boolean,
  jsonb,
  primaryKey,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Products & Services, moved out of the browser.
 *
 * `data` is the whole `GoodsServiceRecord` the catalogue screens already work
 * with, so none of them had to learn a new shape. The columns beside it copy
 * out the few fields an invoice needs, so billing can pick an item without
 * digging through JSON.
 *
 * The id comes from the client (it always has), so it is only unique within a
 * workspace — the primary key is the pair, which also stops one workspace from
 * writing over another's row by reusing an id.
 */
export const catalogueEntries = pgTable(
  "catalogue_entries",
  {
    workspaceId: uuid("workspace_id").notNull(),
    id: text("id").notNull(),
    orgId: uuid("org_id"),
    position: integer("position").notNull().default(0),
    type: text("type").notNull().default("product"),
    name: text("name").notNull(),
    hsn: text("hsn"),
    unit: text("unit"),
    taxRate: numeric("tax_rate", { precision: 6, scale: 2 }).notNull().default("0"),
    sellingPrice: numeric("selling_price", { precision: 14, scale: 2 }),
    /** Whether `sellingPrice` already includes tax. */
    priceIncludesTax: boolean("price_includes_tax").notNull().default(false),
    data: jsonb("data").notNull(),
    createdByUserId: uuid("created_by_user_id"),
    updatedByUserId: uuid("updated_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.id] }),
    index("idx_catalogue_entries_workspace_deleted").on(t.workspaceId, t.deletedAt),
  ]
);

/**
 * An invoice, a quotation, a credit or debit note, or a delivery challan. All
 * have the same shape — a party, lines and totals — so they share a table and
 * differ by `docType`.
 *
 * The customer and the seller are copied onto the document when it is saved.
 * An invoice is a record of what was billed to whom, so renaming a customer or
 * changing the company's GSTIN later must not rewrite ones already issued.
 *
 * Amounts are numerics, read back as strings, so nothing on the way through
 * turns ₹0.10 + ₹0.20 into ₹0.30000000000000004.
 */
export const billingDocuments = pgTable(
  "billing_documents",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    /** "invoice" | "quotation" | "credit_note" | "debit_note" | "delivery_challan" */
    docType: text("doc_type").notNull(),
    /**
     * Invoice: "active" | "cancelled". Quotation: "open" | "converted" | "declined" | "cancelled".
     * Delivery challan: "open" | "delivered" | "returned" | "converted" | "cancelled". Any: "draft".
     */
    status: text("status").notNull(),
    number: text("number").notNull(),
    fy: text("fy").notNull(),
    sequence: integer("sequence").notNull(),
    issueDate: date("issue_date").notNull(),
    /** Due date on an invoice, valid-until on a quotation, return-by on a returnable challan. */
    dueDate: date("due_date"),
    customerId: uuid("customer_id"),
    customer: jsonb("customer").notNull(),
    seller: jsonb("seller").notNull(),
    /** Two-digit GST state code the supply is made to. */
    placeOfSupply: text("place_of_supply"),
    isInterstate: boolean("is_interstate").notNull().default(false),
    /** ISO 4217 currency code the document is billed in (defaults to INR). */
    currency: text("currency").notNull().default("INR"),
    /** Conversion rate to INR at document creation/issue: 1 <currency> = X INR. */
    exchangeRate: numeric("exchange_rate", { precision: 14, scale: 6 }).notNull().default("1"),
    reference: text("reference"),
    notes: text("notes"),
    terms: text("terms"),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).notNull().default("0"),
    discountTotal: numeric("discount_total", { precision: 14, scale: 2 }).notNull().default("0"),
    taxableTotal: numeric("taxable_total", { precision: 14, scale: 2 }).notNull().default("0"),
    cgstTotal: numeric("cgst_total", { precision: 14, scale: 2 }).notNull().default("0"),
    sgstTotal: numeric("sgst_total", { precision: 14, scale: 2 }).notNull().default("0"),
    igstTotal: numeric("igst_total", { precision: 14, scale: 2 }).notNull().default("0"),
    taxTotal: numeric("tax_total", { precision: 14, scale: 2 }).notNull().default("0"),
    roundOff: numeric("round_off", { precision: 14, scale: 2 }).notNull().default("0"),
    /** Taken off the taxable value before tax, spread over the lines and charges. */
    extraDiscount: numeric("extra_discount", { precision: 14, scale: 2 }).notNull().default("0"),
    /** Shipping, packing and the like: `BillingCharge[]`, taxed like a line. */
    charges: jsonb("charges").notNull().default([]),
    /** E-way bill and vehicle details: `TransportDetails`, or null. */
    transport: jsonb("transport"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    /** Sum of the payments against it, kept here so lists need no join. */
    amountPaid: numeric("amount_paid", { precision: 14, scale: 2 }).notNull().default("0"),
    /** On an invoice made from a quotation, the quotation. */
    sourceDocumentId: uuid("source_document_id"),
    /** `SupplyType`: how the supply is taxed, and the title it prints under. */
    supplyType: text("supply_type").notNull().default("tax_invoice"),
    /** The company GST registration supplying; null is the primary one. */
    gstRegistrationId: uuid("gst_registration_id"),
    lutReference: text("lut_reference"),
    cessTotal: numeric("cess_total", { precision: 14, scale: 2 }).notNull().default("0"),
    /** `ShipToDetails`, or null when goods go to the billing address. */
    shipTo: jsonb("ship_to"),
    /** `CustomFieldValue[]` for the fields printed once on the document. */
    customFields: jsonb("custom_fields").notNull().default([]),
    /** `ResolvedTemplate` kept at issue; null on a draft, which prints today's. */
    template: jsonb("template"),
    /** The prefix and suffix entries the number was made with. */
    prefixId: text("prefix_id"),
    suffixId: text("suffix_id"),
    /** On a credit or debit note, the invoice it adjusts. */
    adjustsDocumentId: uuid("adjusts_document_id"),
    noteReason: text("note_reason"),
    /** On an invoice: issued debit notes less issued credit notes. */
    netAdjustment: numeric("net_adjustment", { precision: 14, scale: 2 }).notNull().default("0"),
    /** On an invoice opened from a shop order: that order and the total the buyer saw. */
    sourceOrderId: text("source_order_id"),
    sourceOrderTotal: numeric("source_order_total", { precision: 14, scale: 2 }),
    /** Non-GST expenses / fees paid on behalf of the customer (`BillingExpense[]`). */
    expenses: jsonb("expenses").notNull().default([]),
    /** On a delivery challan: `ChallanType`, why the goods move (Rule 55). Null on every other type. */
    challanType: text("challan_type"),
    /** On a delivery challan: the goods are expected back, by `dueDate` when set. */
    returnable: boolean("returnable").notNull().default(false),
    /** On a delivery challan: `ChallanDelivery`, when it was delivered or came back. */
    delivery: jsonb("delivery"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    updatedByUserId: uuid("updated_by_user_id"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("idx_billing_documents_number").on(t.workspaceId, t.docType, t.number),
    // GST wants one series per GSTIN, so numbers are unique across the org's
    // workspaces too (0065). Partial, as the migration writes it.
    uniqueIndex("idx_billing_documents_org_number")
      .on(t.orgId, t.docType, t.number)
      .where(sql`${t.orgId} IS NOT NULL`),
    index("idx_billing_documents_list").on(t.workspaceId, t.docType, t.issueDate),
    index("idx_billing_documents_customer").on(t.customerId),
    index("idx_billing_documents_source").on(t.sourceDocumentId),
    index("idx_billing_documents_adjusts").on(t.adjustsDocumentId),
    uniqueIndex("idx_billing_documents_source_order")
      .on(t.orgId, t.sourceOrderId)
      .where(sql`${t.sourceOrderId} IS NOT NULL`),
    check(
      "billing_documents_doc_type_check",
      sql`${t.docType} IN ('invoice', 'quotation', 'credit_note', 'debit_note', 'delivery_challan')`
    ),
    check(
      "billing_documents_supply_type_check",
      sql`${t.supplyType} IN ('tax_invoice', 'bill_of_supply', 'reverse_charge', 'export_igst', 'export_lut')`
    ),
    check(
      "billing_documents_challan_type_check",
      sql`(${t.docType} = 'delivery_challan') = (${t.challanType} IS NOT NULL)`
    ),
    check("billing_documents_currency_check", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("billing_documents_exchange_rate_check", sql`${t.exchangeRate} > 0`),
  ]
);

/** One row on an invoice or quotation, with the item copied as it was billed. */
export const billingDocumentLines = pgTable(
  "billing_document_lines",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    documentId: uuid("document_id")
      .notNull()
      .references(() => billingDocuments.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** The catalogue item it came from, if any. Not a foreign key: items can be purged. */
    itemId: text("item_id"),
    name: text("name").notNull(),
    description: text("description"),
    hsn: text("hsn"),
    unit: text("unit"),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull(),
    priceIncludesTax: boolean("price_includes_tax").notNull().default(false),
    discountPercent: numeric("discount_percent", { precision: 5, scale: 2 }).notNull().default("0"),
    taxRate: numeric("tax_rate", { precision: 6, scale: 2 }).notNull().default("0"),
    discountAmount: numeric("discount_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    taxableValue: numeric("taxable_value", { precision: 14, scale: 2 }).notNull(),
    cgst: numeric("cgst", { precision: 14, scale: 2 }).notNull().default("0"),
    sgst: numeric("sgst", { precision: 14, scale: 2 }).notNull().default("0"),
    igst: numeric("igst", { precision: 14, scale: 2 }).notNull().default("0"),
    cessRate: numeric("cess_rate", { precision: 5, scale: 2 }).notNull().default("0"),
    cess: numeric("cess", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    /**
     * "taxable", "nil", "exempt" or "non_gst" (0091). Null: worked out as
     * before (a 0% line is nil-rated, a bill of supply exempt).
     */
    gstTreatment: text("gst_treatment"),
    section: text("section"),
    period: text("period"),
    /** `CustomFieldValue[]` for the fields printed on every line. */
    customFields: jsonb("custom_fields").notNull().default([]),
  },
  (t) => [index("idx_billing_document_lines_document").on(t.documentId, t.position)]
);

/** Money received against an invoice. */
export const billingPayments = pgTable(
  "billing_payments",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => billingDocuments.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    paidOn: date("paid_on").notNull(),
    /** "cash" | "upi" | "bank_transfer" | "card" | "cheque" | "other" */
    mode: text("mode").notNull(),
    reference: text("reference"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_billing_payments_document").on(t.documentId),
    index("idx_billing_payments_workspace").on(t.workspaceId, t.paidOn),
    check("billing_payments_amount_check", sql`${t.amount} > 0`),
  ]
);

/**
 * GST TDS deducted on a payment to a supplier (section 51), for GSTR-7. Each row
 * is one deduction; GSTR-7 for a month lists those paid in it under `gstin`.
 * Migration 0082.
 */
export const billingTdsDeductions = pgTable(
  "billing_tds_deductions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    /** The deductor's GSTIN the return is filed under. */
    gstin: text("gstin").notNull(),
    deducteeGstin: text("deductee_gstin").notNull(),
    deducteeName: text("deductee_name").notNull(),
    paidOn: date("paid_on").notNull(),
    /** Paid without GST: what the TDS is worked out on. */
    amountPaid: numeric("amount_paid", { precision: 14, scale: 2 }).notNull(),
    interState: boolean("inter_state").notNull(),
    igst: numeric("igst", { precision: 14, scale: 2 }).notNull().default("0"),
    cgst: numeric("cgst", { precision: 14, scale: 2 }).notNull().default("0"),
    sgst: numeric("sgst", { precision: 14, scale: 2 }).notNull().default("0"),
    reference: text("reference"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_billing_tds_workspace_period").on(t.workspaceId, t.gstin, t.paidOn),
    check("billing_tds_deductions_amount_paid_check", sql`${t.amountPaid} > 0`),
  ]
);

/**
 * The last number handed out, per workspace, document type and financial year.
 * Superseded by `billingOrgSequences`; still kept up to date so older code on
 * the same database does not hand out a number the org series already used.
 */
export const billingSequences = pgTable(
  "billing_sequences",
  {
    workspaceId: uuid("workspace_id").notNull(),
    docType: text("doc_type").notNull(),
    fy: text("fy").notNull(),
    lastValue: integer("last_value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.docType, t.fy] })]
);

/**
 * The last number handed out, per organization, document type, series and
 * financial year. Bumped with an upsert that returns the new value, so two
 * people saving at the same moment cannot be given the same invoice number,
 * even from two workspaces of the same org.
 */
export const billingOrgSequences = pgTable(
  "billing_org_sequences",
  {
    orgId: uuid("org_id").notNull(),
    docType: text("doc_type").notNull(),
    /** "<registration>|<prefix>": "primary|INV", or a registration id and its prefix. */
    seriesKey: text("series_key").notNull().default(""),
    fy: text("fy").notNull(),
    lastValue: integer("last_value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.docType, t.seriesKey, t.fy] })]
);
