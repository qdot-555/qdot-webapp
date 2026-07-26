-- Storage connections for Bring Your Own Storage (Google Drive Phase 1)
CREATE TABLE IF NOT EXISTS "storage_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "credential_mode" text NOT NULL DEFAULT 'platform_oauth',
  "status" text NOT NULL DEFAULT 'pending',
  "enabled" boolean NOT NULL DEFAULT false,
  "fallback_to_platform" boolean NOT NULL DEFAULT true,
  "account_email" text,
  "account_subject" text,
  "client_id_encrypted" text,
  "client_secret_encrypted" text,
  "refresh_token_encrypted" text,
  "access_token_encrypted" text,
  "access_token_expires_at" timestamptz,
  "key_version" smallint NOT NULL DEFAULT 1,
  "scopes" text[] NOT NULL DEFAULT '{}',
  "root_folder_id" text,
  "root_folder_name" text,
  "root_folder_url" text,
  "drive_id" text,
  "last_health_check_at" timestamptz,
  "last_error_code" text,
  "last_error_message" text,
  "last_error_at" timestamptz,
  "created_by_user_id" uuid NOT NULL,
  "connected_at" timestamptz,
  "disconnected_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "storage_connections_active_org"
  ON "storage_connections" ("org_id")
  WHERE "status" <> 'disconnected';

CREATE INDEX IF NOT EXISTS "idx_storage_connections_org" ON "storage_connections" ("org_id");
CREATE INDEX IF NOT EXISTS "idx_storage_connections_status" ON "storage_connections" ("status");

CREATE TABLE IF NOT EXISTS "storage_folder_map" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "connection_id" uuid NOT NULL REFERENCES "storage_connections"("id") ON DELETE CASCADE,
  "scope_type" text NOT NULL,
  "scope_id" uuid,
  "external_folder_id" text NOT NULL,
  "external_folder_name" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_storage_folder_map_scope"
  ON "storage_folder_map" ("connection_id", "scope_type", COALESCE("scope_id", '00000000-0000-0000-0000-000000000000'));

CREATE INDEX IF NOT EXISTS "idx_storage_folder_map_connection"
  ON "storage_folder_map" ("connection_id");

-- Public view without secrets (for client-safe reads if needed)
CREATE OR REPLACE VIEW "storage_connections_public" AS
SELECT
  id,
  org_id,
  provider,
  status,
  enabled,
  fallback_to_platform,
  account_email,
  root_folder_name,
  root_folder_url,
  last_health_check_at,
  last_error_code,
  connected_at,
  created_at,
  updated_at
FROM "storage_connections"
WHERE status <> 'disconnected';
