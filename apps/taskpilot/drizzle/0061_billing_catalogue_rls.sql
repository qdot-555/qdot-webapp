-- Row level security for the billing and Products & Services tables (0057-0060).
-- The app reaches these tables only through DATABASE_URL, whose role owns them
-- and bypasses RLS, so nothing changes for the app. The Supabase Data API (anon
-- and authenticated keys) gets no rows, same as storage_connections in
-- src/db/rls.sql. Not FORCE ROW LEVEL SECURITY, so the owner keeps access.
-- Additive and idempotent: IF EXISTS on every table and each policy is dropped
-- before it is created, so the apply script can be re-run.

ALTER TABLE IF EXISTS public.billing_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_document_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_org_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.catalogue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.catalogue_collections ENABLE ROW LEVEL SECURITY;

-- DROP POLICY IF EXISTS / CREATE POLICY fail when the table is missing, so each
-- pair only runs if its table exists.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'billing_documents',
    'billing_document_lines',
    'billing_payments',
    'billing_sequences',
    'billing_org_sequences',
    'catalogue_entries',
    'catalogue_collections'
  ]
  LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_deny_all', t);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL USING (false) WITH CHECK (false)',
        t || '_deny_all',
        t
      );
    END IF;
  END LOOP;
END
$$;
