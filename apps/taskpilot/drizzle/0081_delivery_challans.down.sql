-- Rollback for 0081: delivery challans.
-- Refuses while delivery challans exist: the previous doc_type check has no
-- place for them. Cancel and delete them, or keep this migration.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM billing_documents WHERE doc_type = 'delivery_challan') THEN
    RAISE EXCEPTION '0081 rollback: delivery challans still exist';
  END IF;
END $$;

ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_challan_type_check";
ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_doc_type_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_doc_type_check"
  CHECK ("doc_type" IN ('invoice', 'quotation', 'credit_note', 'debit_note'));

ALTER TABLE "billing_documents" DROP COLUMN IF EXISTS "delivery";
ALTER TABLE "billing_documents" DROP COLUMN IF EXISTS "returnable";
ALTER TABLE "billing_documents" DROP COLUMN IF EXISTS "challan_type";

DELETE FROM "billing_org_sequences" WHERE "doc_type" = 'delivery_challan';
