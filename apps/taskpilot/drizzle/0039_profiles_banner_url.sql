-- Cover/banner image URL for personal profiles (uploaded via profile-media storage).
ALTER TABLE "profiles" ADD COLUMN IF NOT EXISTS "banner_url" text;
