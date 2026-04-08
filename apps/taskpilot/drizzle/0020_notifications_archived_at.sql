-- Migration: Add archived_at to notifications for archive/unarchive feature
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS "idx_notifications_recipient_archived" ON "notifications" ("recipient_user_id", "archived_at");
