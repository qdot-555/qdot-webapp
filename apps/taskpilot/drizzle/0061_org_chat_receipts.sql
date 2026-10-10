-- Org Messages: per-recipient delivery / read receipts (single + double ticks).

CREATE TABLE IF NOT EXISTS public.org_chat_message_receipts (
  message_id uuid NOT NULL REFERENCES public.org_chat_messages(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL REFERENCES public.org_chat_threads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  delivered_at timestamptz,
  read_at timestamptz,
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_chat_receipts_thread_user
  ON public.org_chat_message_receipts (thread_id, user_id);

CREATE INDEX IF NOT EXISTS idx_org_chat_receipts_message
  ON public.org_chat_message_receipts (message_id);

ALTER TABLE public.org_chat_message_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_chat_message_receipts REPLICA IDENTITY FULL;

REVOKE ALL ON TABLE public.org_chat_message_receipts FROM anon, authenticated;
GRANT SELECT ON TABLE public.org_chat_message_receipts TO authenticated;

DROP POLICY IF EXISTS org_chat_receipts_select ON public.org_chat_message_receipts;
CREATE POLICY org_chat_receipts_select ON public.org_chat_message_receipts
  FOR SELECT
  USING (public.can_select_org_chat_thread(thread_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.org_chat_message_receipts;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END
$$;
