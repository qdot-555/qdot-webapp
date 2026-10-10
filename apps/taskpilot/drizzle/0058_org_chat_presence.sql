-- Membership-gated presence heartbeat. Not published to Realtime.

CREATE TABLE IF NOT EXISTS public.org_chat_presence (
  user_id uuid NOT NULL,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_org_chat_presence_org_seen
  ON public.org_chat_presence (org_id, last_seen_at);

ALTER TABLE public.org_chat_presence ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.org_chat_presence FROM anon, authenticated;
