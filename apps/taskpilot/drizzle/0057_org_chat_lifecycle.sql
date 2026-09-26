-- Org Messages lifecycle: per-user archive/hide, message tombstones,
-- customer-thread uniqueness, SELECT-only Data API, Realtime publication.

ALTER TABLE public.org_chat_participants
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz;

ALTER TABLE public.org_chat_messages
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS uq_org_chat_customer_participant
  ON public.org_chat_participants (customer_id)
  WHERE participant_kind = 'customer' AND customer_id IS NOT NULL;

-- Browser JWT may SELECT for Realtime; writes stay on Next.js / DATABASE_URL.
REVOKE INSERT, UPDATE, DELETE ON public.org_chat_threads FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.org_chat_participants FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.org_chat_messages FROM anon, authenticated;
GRANT SELECT ON public.org_chat_threads TO authenticated;
GRANT SELECT ON public.org_chat_participants TO authenticated;
GRANT SELECT ON public.org_chat_messages TO authenticated;

-- Metadata-only live events. Do not publish participants (receipts / customer_id).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.org_chat_messages;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END
$$;
