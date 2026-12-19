-- Migration 0082: GST TDS deducted on payments to suppliers, for GSTR-7.
-- A deductor (a government department, local authority, government agency or
-- notified body) takes 2% TDS under section 51 of the CGST Act from what it pays
-- a supplier: 1% CGST + 1% SGST within a State, 2% IGST across States. Each row
-- is one such deduction; GSTR-7 for a month lists the rows paid in it, under the
-- GSTIN the return is filed for. Amounts are in rupees, like the billing tables.
--
-- Additive only: a new table, nothing else changes. Row level security as for
-- the other billing tables (0067): the app's role owns the table and bypasses
-- it; the Supabase Data API gets no rows.
-- Rollback: see 0082_billing_tds_deductions.down.sql.

CREATE TABLE IF NOT EXISTS "billing_tds_deductions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL,
  -- The deductor's GSTIN the return is filed under.
  "gstin" text NOT NULL,
  "deductee_gstin" text NOT NULL,
  "deductee_name" text NOT NULL,
  "paid_on" date NOT NULL,
  -- What was paid, without GST: what the TDS is worked out on.
  "amount_paid" numeric(14, 2) NOT NULL CHECK ("amount_paid" > 0),
  "inter_state" boolean NOT NULL,
  "igst" numeric(14, 2) NOT NULL DEFAULT 0 CHECK ("igst" >= 0),
  "cgst" numeric(14, 2) NOT NULL DEFAULT 0 CHECK ("cgst" >= 0),
  "sgst" numeric(14, 2) NOT NULL DEFAULT 0 CHECK ("sgst" >= 0),
  -- The supplier's invoice or the contract the payment is against.
  "reference" text,
  "notes" text,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_billing_tds_workspace_period"
  ON "billing_tds_deductions" ("workspace_id", "gstin", "paid_on");

ALTER TABLE IF EXISTS public.billing_tds_deductions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_tds_deductions_deny_all ON public.billing_tds_deductions;
CREATE POLICY billing_tds_deductions_deny_all ON public.billing_tds_deductions
  FOR ALL USING (false) WITH CHECK (false);
