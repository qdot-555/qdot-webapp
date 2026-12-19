-- Rollback of 0082_billing_tds_deductions.sql (the TDS deductions recorded for GSTR-7 are lost).
DROP TABLE IF EXISTS "billing_tds_deductions";
