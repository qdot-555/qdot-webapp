-- Multi-currency billing documents: store the ISO 4217 currency code and the
-- exchange rate to INR (1 <currency> = X INR) on each document. Existing INR
-- rows default to ('INR', 1).

ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "currency" text NOT NULL DEFAULT 'INR';
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "exchange_rate" numeric(14, 6) NOT NULL DEFAULT 1;

ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_currency_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_currency_check"
  CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_exchange_rate_check";
ALTER TABLE "billing_documents" ADD CONSTRAINT "billing_documents_exchange_rate_check"
  CHECK ("exchange_rate" > 0);
