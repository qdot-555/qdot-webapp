-- Provider-aware metadata for task attachments (backward-compatible with supabase defaults)

ALTER TABLE "task_description_attachment"
  ADD COLUMN IF NOT EXISTS "storage_provider" text NOT NULL DEFAULT 'supabase',
  ADD COLUMN IF NOT EXISTS "storage_connection_id" uuid REFERENCES "storage_connections"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "external_file_id" text,
  ADD COLUMN IF NOT EXISTS "external_url" text,
  ADD COLUMN IF NOT EXISTS "checksum" text;

ALTER TABLE "task_description_attachment"
  ALTER COLUMN "storage_path" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'task_description_attachment_location_chk'
  ) THEN
    ALTER TABLE "task_description_attachment"
      ADD CONSTRAINT "task_description_attachment_location_chk"
      CHECK (
        (storage_provider = 'supabase' AND storage_path IS NOT NULL)
        OR (storage_provider <> 'supabase' AND external_file_id IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_task_description_attachment_provider"
  ON "task_description_attachment" ("storage_provider", "storage_connection_id");

ALTER TABLE "task_delegation_attachment"
  ADD COLUMN IF NOT EXISTS "storage_provider" text NOT NULL DEFAULT 'supabase',
  ADD COLUMN IF NOT EXISTS "storage_connection_id" uuid REFERENCES "storage_connections"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "external_file_id" text,
  ADD COLUMN IF NOT EXISTS "external_url" text,
  ADD COLUMN IF NOT EXISTS "checksum" text;

ALTER TABLE "task_delegation_attachment"
  ALTER COLUMN "storage_path" DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'task_delegation_attachment_location_chk'
  ) THEN
    ALTER TABLE "task_delegation_attachment"
      ADD CONSTRAINT "task_delegation_attachment_location_chk"
      CHECK (
        (storage_provider = 'supabase' AND storage_path IS NOT NULL)
        OR (storage_provider <> 'supabase' AND external_file_id IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_task_delegation_attachment_provider"
  ON "task_delegation_attachment" ("storage_provider", "storage_connection_id");
