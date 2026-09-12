-- Company statutory fields, feature toggles, and multi-GST registrations

ALTER TABLE company_profiles
ADD COLUMN IF NOT EXISTS cin_number text,
ADD COLUMN IF NOT EXISTS msme_registration_number text,
ADD COLUMN IF NOT EXISTS msme_registration_type text,
ADD COLUMN IF NOT EXISTS msme_credit_days integer DEFAULT 45,
ADD COLUMN IF NOT EXISTS company_features jsonb DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS tds_details jsonb DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS tcs_details jsonb DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS vat_details jsonb DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS excise_details jsonb DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS service_tax_details jsonb DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS company_gst_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid,
  company_profile_id uuid NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  state text NOT NULL,
  registration_type text NOT NULL DEFAULT 'Regular',
  assessee_of_other_territory text DEFAULT 'false',
  gstin text,
  gstr1_periodicity text DEFAULT 'Monthly',
  registration_status text DEFAULT 'Active',
  gst_username text,
  mode_of_filing text DEFAULT 'Not Applicable',
  e_invoice_applicable text DEFAULT 'false',
  e_way_bill_applicable text DEFAULT 'false',
  e_way_bill_applicable_from date,
  e_way_bill_intrastate text DEFAULT 'false',
  is_primary text DEFAULT 'false',
  deactivated_from date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_company_gst_registrations_profile
  ON company_gst_registrations (company_profile_id);

CREATE INDEX IF NOT EXISTS idx_company_gst_registrations_org
  ON company_gst_registrations (org_id);

CREATE INDEX IF NOT EXISTS idx_company_gst_registrations_gstin
  ON company_gst_registrations (gstin);
