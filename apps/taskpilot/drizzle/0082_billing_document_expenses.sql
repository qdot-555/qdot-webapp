-- Non-GST expenses / fees paid on behalf of the customer (CGST Rule 33).
-- Added after tax on invoices so only the actual supply excluding expenses is taxed.
ALTER TABLE "billing_documents" ADD COLUMN IF NOT EXISTS "expenses" jsonb NOT NULL DEFAULT '[]'::jsonb;
