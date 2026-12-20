-- GST treatment per invoice line, and ISD credit as a purchase supply type.
-- Additive: existing rows are unchanged and still pass every check.

-- What a line is for GST: taxable, nil-rated, exempt or non-GST. NULL (every
-- existing line) means worked out as before: a 0% line is nil-rated, a bill of
-- supply is exempt. Feeds GSTR-1 table 8 and GSTR-3B 3.1(c) and 3.1(e).
ALTER TABLE "billing_document_lines"
  ADD COLUMN IF NOT EXISTS "gst_treatment" text;
DO $$ BEGIN
  ALTER TABLE "billing_document_lines"
    ADD CONSTRAINT "billing_document_lines_gst_treatment_check"
    CHECK ("gst_treatment" IN ('taxable', 'nil', 'exempt', 'non_gst'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Credit distributed by an Input Service Distributor (GSTR-2B ISD section,
-- GSTR-3B table 4(A)(4)). Widens the allowed list only.
ALTER TABLE "purchase_bills" DROP CONSTRAINT IF EXISTS "purchase_bills_supply_type_check";
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_supply_type_check"
  CHECK ("supply_type" IN ('regular', 'import_goods', 'import_services', 'sez', 'isd'));
