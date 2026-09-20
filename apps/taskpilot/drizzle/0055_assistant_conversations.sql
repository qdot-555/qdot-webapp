-- Ask TaskPilot floating assistant: per-user conversations + messages.

CREATE TABLE IF NOT EXISTS "assistant_conversations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "workspace_id" uuid NOT NULL REFERENCES "workspaces"("id") ON DELETE CASCADE,
  "title" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_assistant_conversations_user_updated"
  ON "assistant_conversations" ("user_id", "updated_at" DESC);

CREATE TABLE IF NOT EXISTS "assistant_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL REFERENCES "assistant_conversations"("id") ON DELETE CASCADE,
  "role" text NOT NULL,
  "body" text NOT NULL DEFAULT '',
  "payload" jsonb,
  "status" text NOT NULL DEFAULT 'final',
  "plan_expires_at" timestamptz,
  "client_exchange_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "chk_assistant_messages_role" CHECK ("role" IN ('user', 'assistant')),
  CONSTRAINT "chk_assistant_messages_status" CHECK (
    "status" IN ('pending_plan', 'running', 'completed', 'cancelled', 'final', 'failed')
  )
);

CREATE INDEX IF NOT EXISTS "idx_assistant_messages_conversation_created"
  ON "assistant_messages" ("conversation_id", "created_at", "id");

CREATE UNIQUE INDEX IF NOT EXISTS "uq_assistant_messages_exchange_role"
  ON "assistant_messages" ("conversation_id", "client_exchange_id", "role");

ALTER TABLE "assistant_conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assistant_messages" ENABLE ROW LEVEL SECURITY;
