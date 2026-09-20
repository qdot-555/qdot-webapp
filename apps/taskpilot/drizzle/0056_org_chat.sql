-- Org people chat: DMs, groups, customer support threads.

CREATE TABLE IF NOT EXISTS "org_chat_threads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "title" text,
  "dm_pair_key" text,
  "created_by_user_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "last_message_at" timestamptz,
  CONSTRAINT "chk_org_chat_threads_kind" CHECK ("kind" IN ('dm', 'group', 'customer'))
);

CREATE INDEX IF NOT EXISTS "idx_org_chat_threads_org_last"
  ON "org_chat_threads" ("org_id", "last_message_at" DESC NULLS LAST);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_org_chat_threads_dm_pair"
  ON "org_chat_threads" ("org_id", "dm_pair_key")
  WHERE "dm_pair_key" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "org_chat_participants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "thread_id" uuid NOT NULL REFERENCES "org_chat_threads"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL,
  "participant_kind" text NOT NULL,
  "customer_id" uuid REFERENCES "customers"("id") ON DELETE SET NULL,
  "last_read_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "chk_org_chat_participants_kind" CHECK ("participant_kind" IN ('member', 'customer'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_org_chat_participants_thread_user"
  ON "org_chat_participants" ("thread_id", "user_id");

CREATE INDEX IF NOT EXISTS "idx_org_chat_participants_user"
  ON "org_chat_participants" ("user_id");

CREATE TABLE IF NOT EXISTS "org_chat_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "thread_id" uuid NOT NULL REFERENCES "org_chat_threads"("id") ON DELETE CASCADE,
  "author_user_id" uuid NOT NULL,
  "body" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_org_chat_messages_thread_created"
  ON "org_chat_messages" ("thread_id", "created_at", "id");

ALTER TABLE "org_chat_threads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_chat_participants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "org_chat_messages" ENABLE ROW LEVEL SECURITY;
