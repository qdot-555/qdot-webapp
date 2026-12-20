-- Reverses 0091. Fails if any purchase is recorded as ISD: remove those first.
ALTER TABLE "purchase_bills" DROP CONSTRAINT IF EXISTS "purchase_bills_supply_type_check";
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_supply_type_check"
  CHECK ("supply_type" IN ('regular', 'import_goods', 'import_services', 'sez'));
ALTER TABLE "billing_document_lines" DROP CONSTRAINT IF EXISTS "billing_document_lines_gst_treatment_check";
ALTER TABLE "billing_document_lines" DROP COLUMN IF EXISTS "gst_treatment";
