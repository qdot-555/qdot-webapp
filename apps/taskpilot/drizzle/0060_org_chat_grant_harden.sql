-- Org Messages production grant harden.
-- Browser roles: authenticated SELECT only on chat tables; anon gets nothing.
-- Presence stays fully revoked. can_select_org_chat_thread: authenticated only.

REVOKE ALL ON TABLE public.org_chat_threads FROM anon, authenticated;
REVOKE ALL ON TABLE public.org_chat_participants FROM anon, authenticated;
REVOKE ALL ON TABLE public.org_chat_messages FROM anon, authenticated;

GRANT SELECT ON TABLE public.org_chat_threads TO authenticated;
GRANT SELECT ON TABLE public.org_chat_participants TO authenticated;
GRANT SELECT ON TABLE public.org_chat_messages TO authenticated;

ALTER TABLE IF EXISTS public.org_chat_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.org_chat_presence FROM anon, authenticated;

REVOKE ALL ON FUNCTION public.can_select_org_chat_thread(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_select_org_chat_thread(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_select_org_chat_thread(UUID) TO authenticated;
