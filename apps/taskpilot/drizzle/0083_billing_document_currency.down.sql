ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_exchange_rate_check";
ALTER TABLE "billing_documents" DROP CONSTRAINT IF EXISTS "billing_documents_currency_check";
ALTER TABLE "billing_documents" DROP COLUMN IF EXISTS "exchange_rate";
ALTER TABLE "billing_documents" DROP COLUMN IF EXISTS "currency";
