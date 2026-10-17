-- Extra discount, additional charges and transport (e-way bill) on billing documents.
-- Additive only: new columns with defaults, so code that does not know them keeps working.

ALTER TABLE billing_documents
  ADD COLUMN IF NOT EXISTS extra_discount numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS charges jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS transport jsonb;
