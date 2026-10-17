-- Outbox claim lease so processing jobs are not reclaimed while still within lease.

ALTER TABLE public.notification_outbox
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

CREATE INDEX IF NOT EXISTS idx_notification_outbox_lease
  ON public.notification_outbox (status, locked_until)
  WHERE status = 'processing';
