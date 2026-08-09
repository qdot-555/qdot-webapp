-- Enforce unique non-empty phone_digits on profiles (OTP login identity).
-- Resolve any duplicates reported by scripts/sync-profile-phones-to-supabase.ts
-- before applying this migration.

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_phone_digits_unique
  ON profiles (phone_digits)
  WHERE phone_digits IS NOT NULL AND phone_digits <> '';
