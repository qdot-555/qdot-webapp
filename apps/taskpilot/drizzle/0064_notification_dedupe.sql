-- Per-recipient idempotency for notification intents (dedupeKey).
-- Canonical copy: apps/notification-service/drizzle/0064_notification_dedupe.sql

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS dedupe_key text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_recipient_dedupe
  ON public.notifications (recipient_user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;
