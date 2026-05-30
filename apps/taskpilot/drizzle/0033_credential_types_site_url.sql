ALTER TABLE credential_types
ADD COLUMN IF NOT EXISTS site_url text;
