-- What a purchase line is for GSTR-3B table 5: nil-rated, exempt or non-GST
-- inward supplies. Null: worked out from the rate (a 0% line is nil-rated or
-- exempt). Additive: existing rows keep null.
ALTER TABLE purchase_bill_lines ADD COLUMN IF NOT EXISTS gst_treatment text;

DO $$
BEGIN
  ALTER TABLE purchase_bill_lines
    ADD CONSTRAINT purchase_bill_lines_gst_treatment_check
    CHECK (gst_treatment IS NULL OR gst_treatment IN ('taxable', 'nil', 'exempt', 'non_gst'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
