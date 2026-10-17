-- Invoice templates, custom fields, prefix series per GSTIN, supply types,
-- cess, credit and debit notes, and marketplace orders that open an invoice.
-- Additive only, and every statement is idempotent so the apply script can be
-- re-run. Existing documents read exactly as before: tax invoice, no cess, no
-- custom fields, Classic template.

-- Documents ---------------------------------------------------------------------

ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "supply_type" text NOT NULL DEFAULT 'tax_invoice';
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "gst_registration_id" uuid;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "lut_reference" text;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "cess_total" numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "ship_to" jsonb;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "custom_fields" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "template" jsonb;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "prefix_id" text;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "suffix_id" text;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "adjusts_document_id" uuid;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "note_reason" text;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "net_adjustment" numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "source_order_id" text;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "source_order_total" numeric(14, 2);

ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_doc_type_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_doc_type_check"
  CHECK ("doc_type" IN ('invoice', 'quotation', 'credit_note', 'debit_note'));

ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_supply_type_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_supply_type_check"
  CHECK ("supply_type" IN ('tax_invoice', 'bill_of_supply', 'reverse_charge', 'export_igst', 'export_lut'));

CREATE INDEX IF NOT EXISTS "idx_billing_documents_adjusts" ON "billing_documents" ("adjusts_document_id");

-- One invoice per shop order: two creates at once cannot make two drafts.
CREATE UNIQUE INDEX IF NOT EXISTS "idx_billing_documents_source_order"
  ON "billing_documents" ("org_id", "source_order_id")
  WHERE "source_order_id" IS NOT NULL;

-- Lines -------------------------------------------------------------------------

ALTER TABLE "billing_document_lines" ADD COLUMN IF NOT EXISTS "cess_rate" numeric(5, 2) NOT NULL DEFAULT 0;
ALTER TABLE "billing_document_lines" ADD COLUMN IF NOT EXISTS "cess" numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE "billing_document_lines" ADD COLUMN IF NOT EXISTS "section" text;
ALTER TABLE "billing_document_lines" ADD COLUMN IF NOT EXISTS "period" text;
ALTER TABLE "billing_document_lines" ADD COLUMN IF NOT EXISTS "custom_fields" jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Number series: one per prefix --------------------------------------------------
-- A series used to be one counter per document type and year. Each prefix now
-- has its own, keyed "<registration>|<prefix>", where the registration is
-- "primary" or a GST registration id. The counter an org already has becomes
-- the series of the prefix it was printing with, so the next invoice neither
-- skips nor repeats a number.

ALTER TABLE "billing_org_sequences" ADD COLUMN IF NOT EXISTS "series_key" text NOT NULL DEFAULT '';

UPDATE "billing_org_sequences" s
SET "series_key" = 'primary|' || COALESCE(
  NULLIF(o."settings" -> 'billing' ->> CASE s."doc_type" WHEN 'quotation' THEN 'quotationPrefix' ELSE 'invoicePrefix' END, ''),
  CASE s."doc_type" WHEN 'quotation' THEN 'QT' ELSE 'INV' END
)
FROM "organizations" o
WHERE o."id" = s."org_id" AND s."series_key" = '';

-- An org without a row in organizations keeps the defaults.
UPDATE "billing_org_sequences"
SET "series_key" = 'primary|' || CASE "doc_type" WHEN 'quotation' THEN 'QT' ELSE 'INV' END
WHERE "series_key" = '';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'billing_org_sequences_pkey'
      AND conrelid = 'billing_org_sequences'::regclass
      AND array_length(conkey, 1) = 3
  ) THEN
    ALTER TABLE "billing_org_sequences" DROP CONSTRAINT "billing_org_sequences_pkey";
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'billing_org_sequences_pkey' AND conrelid = 'billing_org_sequences'::regclass
  ) THEN
    ALTER TABLE "billing_org_sequences"
      ADD CONSTRAINT "billing_org_sequences_pkey" PRIMARY KEY ("org_id", "doc_type", "series_key", "fy");
  END IF;
END $$;

-- Marketplace orders --------------------------------------------------------------

ALTER TABLE "marketplace_orders" ADD COLUMN IF NOT EXISTS "workspace_id" uuid;
ALTER TABLE "marketplace_orders" ADD COLUMN IF NOT EXISTS "billing_document_id" uuid;
