-- Delivery challans (CGST Rule 55): goods moved in lieu of an invoice, for job
-- work, on approval, liquid gas, lots against an invoice, line sales, own use,
-- exhibitions and the like. They share billing_documents with invoices and
-- quotations, number from their own series per GSTIN, and print in triplicate.
-- Additive only, and every statement is idempotent so the apply script can be
-- re-run. Existing documents read exactly as before: no challan type, not
-- returnable, no delivery record.

ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "challan_type" text;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "returnable" boolean NOT NULL DEFAULT false;
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "delivery" jsonb;

ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_doc_type_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_doc_type_check"
  CHECK ("doc_type" IN ('invoice', 'quotation', 'credit_note', 'debit_note', 'delivery_challan'));

-- A challan always says why the goods move; nothing else carries a challan type.
ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_challan_type_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_challan_type_check"
  CHECK (("doc_type" = 'delivery_challan') = ("challan_type" IS NOT NULL));
