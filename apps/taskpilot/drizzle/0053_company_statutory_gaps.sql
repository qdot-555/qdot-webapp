-- Close Tally company-settings gaps: GST rates, MSME/credit history, price levels

ALTER TABLE company_profiles
ADD COLUMN IF NOT EXISTS gst_rate_details jsonb DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS company_msme_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid,
  company_profile_id uuid NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  registration_number text,
  registration_type text,
  effective_from date NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_msme_history_profile
  ON company_msme_history (company_profile_id);
CREATE INDEX IF NOT EXISTS idx_company_msme_history_org
  ON company_msme_history (org_id);

CREATE TABLE IF NOT EXISTS company_credit_days_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid,
  company_profile_id uuid NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  credit_days integer NOT NULL,
  effective_from date NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_credit_days_history_profile
  ON company_credit_days_history (company_profile_id);
CREATE INDEX IF NOT EXISTS idx_company_credit_days_history_org
  ON company_credit_days_history (org_id);

CREATE TABLE IF NOT EXISTS company_price_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid,
  company_profile_id uuid NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  is_default text DEFAULT 'false',
  sort_order integer DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_price_levels_profile
  ON company_price_levels (company_profile_id);
CREATE INDEX IF NOT EXISTS idx_company_price_levels_org
  ON company_price_levels (org_id);
