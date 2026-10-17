-- Outbox claim lease so processing jobs are not reclaimed while still within lease.
-- Canonical copy: apps/notification-service/drizzle/0065_notification_outbox_lease.sql

ALTER TABLE public.notification_outbox
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

CREATE INDEX IF NOT EXISTS idx_notification_outbox_lease
  ON public.notification_outbox (status, locked_until)
  WHERE status = 'processing';
