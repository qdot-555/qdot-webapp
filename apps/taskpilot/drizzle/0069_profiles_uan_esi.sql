-- Add statutory, banking, and identifier columns to profiles if missing
ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS banner_url text,
ADD COLUMN IF NOT EXISTS bank_account_number text,
ADD COLUMN IF NOT EXISTS ifsc_code text,
ADD COLUMN IF NOT EXISTS account_type text,
ADD COLUMN IF NOT EXISTS account_holder_type text,
ADD COLUMN IF NOT EXISTS uan_number text,
ADD COLUMN IF NOT EXISTS esi_number text;
