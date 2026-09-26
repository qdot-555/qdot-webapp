-- Inbox live updates: publish thread metadata (no message body).
-- REPLICA IDENTITY FULL is required for Realtime RLS on UPDATE.

ALTER TABLE public.org_chat_threads REPLICA IDENTITY FULL;
ALTER TABLE public.org_chat_messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.org_chat_threads;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END
$$;
