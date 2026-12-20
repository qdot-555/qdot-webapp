ALTER TABLE purchase_bill_lines DROP CONSTRAINT IF EXISTS purchase_bill_lines_gst_treatment_check;
ALTER TABLE purchase_bill_lines DROP COLUMN IF EXISTS gst_treatment;
