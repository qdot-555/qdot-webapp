-- File Explorer: index, outbox, backfill checkpoint + folder map scope_key

ALTER TABLE "storage_folder_map"
  ADD COLUMN IF NOT EXISTS "scope_key" text;

DROP INDEX IF EXISTS "uq_storage_folder_map_scope";

CREATE UNIQUE INDEX IF NOT EXISTS "uq_storage_folder_map_scope_key"
  ON "storage_folder_map" (
    "connection_id",
    "scope_type",
    COALESCE("scope_key", "scope_id"::text, '')
  );

CREATE TABLE IF NOT EXISTS "file_explorer_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "customer_id" uuid NOT NULL REFERENCES "customers"("id") ON DELETE RESTRICT,
  "fy_key" text NOT NULL,
  "fy_label" text NOT NULL,
  "attachment_kind" text NOT NULL,
  "attachment_id" uuid NOT NULL,
  "task_id" uuid NOT NULL,
  "board_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL,
  "file_name" text NOT NULL,
  "content_type" text,
  "size_bytes" bigint NOT NULL DEFAULT 0,
  "storage_provider" text NOT NULL DEFAULT 'supabase',
  "external_url" text,
  "uploaded_at" timestamptz NOT NULL,
  "uploaded_by_user_id" uuid,
  "is_canonical" boolean NOT NULL DEFAULT false,
  "drive_shortcut_file_id" text,
  "drive_parent_folder_id" text,
  "availability" text NOT NULL DEFAULT 'available',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "file_explorer_entries_kind_chk"
    CHECK ("attachment_kind" IN ('description', 'delegation')),
  CONSTRAINT "file_explorer_entries_availability_chk"
    CHECK ("availability" IN ('available', 'missing_external', 'provider_error'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_file_explorer_entries_org_customer_att"
  ON "file_explorer_entries" ("org_id", "customer_id", "attachment_kind", "attachment_id");

CREATE INDEX IF NOT EXISTS "idx_file_explorer_entries_org_customer_fy"
  ON "file_explorer_entries" ("org_id", "customer_id", "fy_key", "uploaded_at");

CREATE INDEX IF NOT EXISTS "idx_file_explorer_entries_org_workspace_customer"
  ON "file_explorer_entries" ("org_id", "workspace_id", "customer_id");

CREATE INDEX IF NOT EXISTS "idx_file_explorer_entries_org_task"
  ON "file_explorer_entries" ("org_id", "task_id");

CREATE INDEX IF NOT EXISTS "idx_file_explorer_entries_org_file_name"
  ON "file_explorer_entries" ("org_id", "file_name");

CREATE TABLE IF NOT EXISTS "file_explorer_sync_outbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "op" text NOT NULL,
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "status" text NOT NULL DEFAULT 'pending',
  "attempts" integer NOT NULL DEFAULT 0,
  "next_run_at" timestamptz NOT NULL DEFAULT now(),
  "last_error" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_file_explorer_outbox_claim"
  ON "file_explorer_sync_outbox" ("status", "next_run_at");

CREATE INDEX IF NOT EXISTS "idx_file_explorer_outbox_org"
  ON "file_explorer_sync_outbox" ("org_id");

CREATE TABLE IF NOT EXISTS "file_explorer_backfill_checkpoint" (
  "org_id" uuid PRIMARY KEY REFERENCES "organizations"("id") ON DELETE CASCADE,
  "phase" text NOT NULL DEFAULT 'index',
  "cursor_kind" text,
  "cursor_id" uuid,
  "stats" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE "file_explorer_entries" FROM PUBLIC;
REVOKE ALL ON TABLE "file_explorer_sync_outbox" FROM PUBLIC;
REVOKE ALL ON TABLE "file_explorer_backfill_checkpoint" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "file_explorer_entries" FROM anon;
    REVOKE ALL ON TABLE "file_explorer_sync_outbox" FROM anon;
    REVOKE ALL ON TABLE "file_explorer_backfill_checkpoint" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "file_explorer_entries" FROM authenticated;
    REVOKE ALL ON TABLE "file_explorer_sync_outbox" FROM authenticated;
    REVOKE ALL ON TABLE "file_explorer_backfill_checkpoint" FROM authenticated;
  END IF;
END $$;
