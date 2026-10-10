-- Billing: invoices, quotations and payments, plus the Products & Services
-- catalogue moved out of browser storage so invoices can pick items from it.
-- Every statement is idempotent so the apply script can be re-run safely.

CREATE TABLE IF NOT EXISTS "catalogue_entries" (
  "workspace_id" uuid NOT NULL,
  "id" text NOT NULL,
  "org_id" uuid,
  "position" integer NOT NULL DEFAULT 0,
  "type" text NOT NULL DEFAULT 'product',
  "name" text NOT NULL,
  "hsn" text,
  "unit" text,
  "tax_rate" numeric(6, 2) NOT NULL DEFAULT 0,
  "selling_price" numeric(14, 2),
  "price_includes_tax" boolean NOT NULL DEFAULT false,
  "data" jsonb NOT NULL,
  "created_by_user_id" uuid,
  "updated_by_user_id" uuid,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "deleted_at" timestamptz,
  PRIMARY KEY ("workspace_id", "id")
);
CREATE INDEX IF NOT EXISTS "idx_catalogue_entries_workspace_deleted"
  ON "catalogue_entries" ("workspace_id", "deleted_at");

CREATE TABLE IF NOT EXISTS "billing_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL,
  "doc_type" text NOT NULL CHECK ("doc_type" IN ('invoice', 'quotation')),
  "status" text NOT NULL,
  "number" text NOT NULL,
  "fy" text NOT NULL,
  "sequence" integer NOT NULL,
  "issue_date" date NOT NULL,
  "due_date" date,
  "customer_id" uuid,
  "customer" jsonb NOT NULL,
  "seller" jsonb NOT NULL,
  "place_of_supply" text,
  "is_interstate" boolean NOT NULL DEFAULT false,
  "reference" text,
  "notes" text,
  "terms" text,
  "subtotal" numeric(14, 2) NOT NULL DEFAULT 0,
  "discount_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "taxable_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "cgst_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "sgst_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "igst_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "tax_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "round_off" numeric(14, 2) NOT NULL DEFAULT 0,
  "total" numeric(14, 2) NOT NULL DEFAULT 0,
  "amount_paid" numeric(14, 2) NOT NULL DEFAULT 0,
  "source_document_id" uuid,
  "created_by_user_id" uuid NOT NULL,
  "updated_by_user_id" uuid,
  "cancelled_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_billing_documents_number"
  ON "billing_documents" ("workspace_id", "doc_type", "number");
CREATE INDEX IF NOT EXISTS "idx_billing_documents_list"
  ON "billing_documents" ("workspace_id", "doc_type", "issue_date");
CREATE INDEX IF NOT EXISTS "idx_billing_documents_customer"
  ON "billing_documents" ("customer_id");
CREATE INDEX IF NOT EXISTS "idx_billing_documents_source"
  ON "billing_documents" ("source_document_id");

CREATE TABLE IF NOT EXISTS "billing_document_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "document_id" uuid NOT NULL REFERENCES "billing_documents" ("id") ON DELETE CASCADE,
  "position" integer NOT NULL,
  "item_id" text,
  "name" text NOT NULL,
  "description" text,
  "hsn" text,
  "unit" text,
  "quantity" numeric(14, 3) NOT NULL,
  "unit_price" numeric(14, 2) NOT NULL,
  "price_includes_tax" boolean NOT NULL DEFAULT false,
  "discount_percent" numeric(5, 2) NOT NULL DEFAULT 0,
  "tax_rate" numeric(6, 2) NOT NULL DEFAULT 0,
  "discount_amount" numeric(14, 2) NOT NULL DEFAULT 0,
  "taxable_value" numeric(14, 2) NOT NULL,
  "cgst" numeric(14, 2) NOT NULL DEFAULT 0,
  "sgst" numeric(14, 2) NOT NULL DEFAULT 0,
  "igst" numeric(14, 2) NOT NULL DEFAULT 0,
  "total" numeric(14, 2) NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_billing_document_lines_document"
  ON "billing_document_lines" ("document_id", "position");

CREATE TABLE IF NOT EXISTS "billing_payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL,
  "document_id" uuid NOT NULL REFERENCES "billing_documents" ("id") ON DELETE CASCADE,
  "amount" numeric(14, 2) NOT NULL CHECK ("amount" > 0),
  "paid_on" date NOT NULL,
  "mode" text NOT NULL,
  "reference" text,
  "notes" text,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_billing_payments_document"
  ON "billing_payments" ("document_id");
CREATE INDEX IF NOT EXISTS "idx_billing_payments_workspace"
  ON "billing_payments" ("workspace_id", "paid_on");

CREATE TABLE IF NOT EXISTS "billing_sequences" (
  "workspace_id" uuid NOT NULL,
  "doc_type" text NOT NULL,
  "fy" text NOT NULL,
  "last_value" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("workspace_id", "doc_type", "fy")
);
