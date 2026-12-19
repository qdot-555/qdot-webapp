-- Migration 0086: purchases. The bills a business receives from its suppliers,
-- their item lines, and what it has paid against them. They feed GSTR-3B's
-- input tax credit (table 4) and inward reverse-charge supplies (3.1(d)), and are
-- what GSTR-2B is matched against.
--
-- `kind`: the supplier's tax invoice ("bill"), or a credit or debit note from
-- the supplier against one. `itc`: whether its tax is claimed as input tax
-- credit ("eligible"), blocked under section 17(5) ("blocked"), or not claimed
-- ("not_claimed"). `itc_period` (MMYYYY) is the return the credit is taken in,
-- the bill's month unless it is claimed later. Amounts are in rupees, like the
-- billing tables.
--
-- Additive only: three new tables, nothing else changes. Row level security as
-- for the other billing tables (0067): the app's role owns the tables and
-- bypasses it; the Supabase Data API gets no rows.
-- Rollback: see 0086_purchase_bills.down.sql.

CREATE TABLE IF NOT EXISTS "purchase_bills" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL,
  "kind" text NOT NULL DEFAULT 'bill' CHECK ("kind" IN ('bill', 'credit_note', 'debit_note')),
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('draft', 'active', 'cancelled')),
  "vendor_id" uuid REFERENCES "vendors" ("id") ON DELETE SET NULL,
  -- The supplier as on the bill: { name, gstin, stateCode, address, phone }.
  "vendor" jsonb NOT NULL,
  -- The supplier's own invoice or note number.
  "bill_number" text NOT NULL,
  "bill_date" date NOT NULL,
  "due_date" date,
  "fy" text NOT NULL,
  -- Our GSTIN the bill was issued to; null for an unregistered business.
  "gstin" text,
  "place_of_supply" text NOT NULL,
  "is_interstate" boolean NOT NULL,
  "reverse_charge" boolean NOT NULL DEFAULT false,
  "supply_type" text NOT NULL DEFAULT 'regular'
    CHECK ("supply_type" IN ('regular', 'import_goods', 'import_services', 'sez')),
  "itc" text NOT NULL DEFAULT 'eligible' CHECK ("itc" IN ('eligible', 'blocked', 'not_claimed')),
  "itc_period" text NOT NULL,
  -- A note: the bill it adjusts.
  "adjusts_bill_id" uuid REFERENCES "purchase_bills" ("id") ON DELETE SET NULL,
  "taxable_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "cgst_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "sgst_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "igst_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "cess_total" numeric(14, 2) NOT NULL DEFAULT 0,
  "round_off" numeric(14, 2) NOT NULL DEFAULT 0,
  "total" numeric(14, 2) NOT NULL DEFAULT 0,
  "amount_paid" numeric(14, 2) NOT NULL DEFAULT 0 CHECK ("amount_paid" >= 0),
  "notes" text,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_purchase_bills_workspace_date"
  ON "purchase_bills" ("workspace_id", "bill_date");
CREATE INDEX IF NOT EXISTS "idx_purchase_bills_workspace_itc_period"
  ON "purchase_bills" ("workspace_id", "itc_period");
CREATE INDEX IF NOT EXISTS "idx_purchase_bills_vendor" ON "purchase_bills" ("vendor_id");
-- The same supplier's bill number entered twice is a mistake; cancelled ones aside.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_purchase_bills_supplier_number"
  ON "purchase_bills" (
    "workspace_id",
    "kind",
    upper("bill_number"),
    coalesce(upper("vendor" ->> 'gstin'), lower("vendor" ->> 'name')),
    "fy"
  )
  WHERE "status" <> 'cancelled';

CREATE TABLE IF NOT EXISTS "purchase_bill_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "bill_id" uuid NOT NULL REFERENCES "purchase_bills" ("id") ON DELETE CASCADE,
  "position" integer NOT NULL,
  "name" text NOT NULL,
  "hsn" text,
  "unit" text,
  "quantity" numeric(14, 3) NOT NULL,
  "unit_price" numeric(14, 2) NOT NULL,
  "price_includes_tax" boolean NOT NULL DEFAULT false,
  "discount_percent" numeric(5, 2) NOT NULL DEFAULT 0,
  "discount_amount" numeric(14, 2) NOT NULL DEFAULT 0,
  "taxable_value" numeric(14, 2) NOT NULL,
  "tax_rate" numeric(6, 2) NOT NULL DEFAULT 0,
  "cess_rate" numeric(5, 2) NOT NULL DEFAULT 0,
  "cgst" numeric(14, 2) NOT NULL DEFAULT 0,
  "sgst" numeric(14, 2) NOT NULL DEFAULT 0,
  "igst" numeric(14, 2) NOT NULL DEFAULT 0,
  "cess" numeric(14, 2) NOT NULL DEFAULT 0,
  "total" numeric(14, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_purchase_bill_lines_bill" ON "purchase_bill_lines" ("bill_id", "position");

CREATE TABLE IF NOT EXISTS "purchase_payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL,
  "bill_id" uuid NOT NULL REFERENCES "purchase_bills" ("id") ON DELETE CASCADE,
  "amount" numeric(14, 2) NOT NULL CHECK ("amount" > 0),
  "paid_on" date NOT NULL,
  "mode" text NOT NULL,
  "reference" text,
  "notes" text,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_purchase_payments_bill" ON "purchase_payments" ("bill_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_payments_workspace_date" ON "purchase_payments" ("workspace_id", "paid_on");

ALTER TABLE IF EXISTS public.purchase_bills ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS purchase_bills_deny_all ON public.purchase_bills;
CREATE POLICY purchase_bills_deny_all ON public.purchase_bills FOR ALL USING (false) WITH CHECK (false);

ALTER TABLE IF EXISTS public.purchase_bill_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS purchase_bill_lines_deny_all ON public.purchase_bill_lines;
CREATE POLICY purchase_bill_lines_deny_all ON public.purchase_bill_lines FOR ALL USING (false) WITH CHECK (false);

ALTER TABLE IF EXISTS public.purchase_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS purchase_payments_deny_all ON public.purchase_payments;
CREATE POLICY purchase_payments_deny_all ON public.purchase_payments FOR ALL USING (false) WITH CHECK (false);
