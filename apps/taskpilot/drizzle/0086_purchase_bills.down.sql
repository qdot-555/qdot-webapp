-- Rollback of 0086_purchase_bills.sql (every purchase bill, line and payment is lost).
DROP TABLE IF EXISTS "purchase_payments";
DROP TABLE IF EXISTS "purchase_bill_lines";
DROP TABLE IF EXISTS "purchase_bills";
