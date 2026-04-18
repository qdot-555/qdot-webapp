ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS identity_verification_status text NOT NULL DEFAULT 'unverified',
ADD COLUMN IF NOT EXISTS identity_verification_provider text,
ADD COLUMN IF NOT EXISTS identity_verification_reference text,
ADD COLUMN IF NOT EXISTS identity_verified_at timestamptz,
ADD COLUMN IF NOT EXISTS identity_verified_name text,
ADD COLUMN IF NOT EXISTS identity_verified_dob text,
ADD COLUMN IF NOT EXISTS identity_verified_gender text,
ADD COLUMN IF NOT EXISTS identity_verified_address text,
ADD COLUMN IF NOT EXISTS identity_verified_document_type text,
ADD COLUMN IF NOT EXISTS identity_verified_metadata jsonb;

CREATE INDEX IF NOT EXISTS idx_profiles_identity_verification_status
  ON profiles (identity_verification_status);
