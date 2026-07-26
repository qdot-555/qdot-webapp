ALTER TABLE company_profiles
ADD COLUMN IF NOT EXISTS pan_verification_status text NOT NULL DEFAULT 'unverified',
ADD COLUMN IF NOT EXISTS pan_verification_provider text,
ADD COLUMN IF NOT EXISTS pan_verification_reference text,
ADD COLUMN IF NOT EXISTS pan_verified_at timestamptz,
ADD COLUMN IF NOT EXISTS pan_verified_name text,
ADD COLUMN IF NOT EXISTS pan_verified_metadata jsonb,
ADD COLUMN IF NOT EXISTS pan_consent_given text DEFAULT 'false';

CREATE INDEX IF NOT EXISTS idx_company_profiles_pan_verification_status
  ON company_profiles (pan_verification_status);
