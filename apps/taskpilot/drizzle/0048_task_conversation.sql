-- Replace comments with per-task conversation messages + attachments.

DELETE FROM mentions WHERE source_type = 'comment';

DROP TABLE IF EXISTS task_comment_history CASCADE;
DROP TABLE IF EXISTS comments CASCADE;

CREATE TABLE IF NOT EXISTS "task_conversation_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "author_user_id" uuid NOT NULL,
  "body" text NOT NULL DEFAULT '',
  "idempotency_key" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz
);

CREATE INDEX IF NOT EXISTS "idx_task_conversation_messages_task_created"
  ON "task_conversation_messages" ("task_id", "created_at", "id");

CREATE UNIQUE INDEX IF NOT EXISTS "uq_task_conversation_idempotency"
  ON "task_conversation_messages" ("task_id", "author_user_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "task_conversation_message_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "message_id" uuid,
  "edited_by_user_id" uuid NOT NULL,
  "action" text NOT NULL,
  "previous_body" text,
  "next_body" text,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_task_conversation_history_task"
  ON "task_conversation_message_history" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_conversation_history_task_created"
  ON "task_conversation_message_history" ("task_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_task_conversation_history_message"
  ON "task_conversation_message_history" ("message_id");

CREATE TABLE IF NOT EXISTS "task_conversation_attachment" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "message_id" uuid NOT NULL REFERENCES "task_conversation_messages"("id") ON DELETE CASCADE,
  "storage_path" text,
  "storage_provider" text DEFAULT 'supabase' NOT NULL,
  "storage_connection_id" uuid,
  "external_file_id" text,
  "external_url" text,
  "checksum" text,
  "file_name" text NOT NULL,
  "content_type" text,
  "size_bytes" integer NOT NULL,
  "uploaded_by_user_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_task_conversation_attachment_message"
  ON "task_conversation_attachment" ("message_id");
CREATE INDEX IF NOT EXISTS "idx_task_conversation_attachment_provider"
  ON "task_conversation_attachment" ("storage_provider", "storage_connection_id");

ALTER TABLE "task_conversation_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_conversation_message_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_conversation_attachment" ENABLE ROW LEVEL SECURITY;
