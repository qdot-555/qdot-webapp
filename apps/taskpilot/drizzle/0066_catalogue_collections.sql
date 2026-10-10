-- Products & Services: categories, groups and price lists, moved out of browser
-- storage to sit beside the items in "catalogue_entries" (0063).
-- Additive only: every statement is idempotent so the apply script can be re-run
-- safely, and nothing existing is altered or dropped.

CREATE TABLE IF NOT EXISTS "catalogue_collections" (
  "workspace_id" uuid NOT NULL,
  "id" text NOT NULL,
  "kind" text NOT NULL CHECK ("kind" IN ('category', 'group', 'price_list')),
  "org_id" uuid,
  "position" integer NOT NULL DEFAULT 0,
  "data" jsonb NOT NULL,
  "created_by_user_id" uuid,
  "updated_by_user_id" uuid,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "deleted_at" timestamptz,
  PRIMARY KEY ("workspace_id", "id")
);
CREATE INDEX IF NOT EXISTS "idx_catalogue_collections_workspace_kind"
  ON "catalogue_collections" ("workspace_id", "kind", "deleted_at");

-- Row level security: the app uses DATABASE_URL (table owner, bypasses RLS);
-- the Supabase Data API gets nothing. Same as storage_connections in
-- src/db/rls.sql. Re-applied with the other new tables by 0067.
ALTER TABLE IF EXISTS public.catalogue_collections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS catalogue_collections_deny_all ON public.catalogue_collections;
CREATE POLICY catalogue_collections_deny_all ON public.catalogue_collections
  FOR ALL
  USING (false)
  WITH CHECK (false);
