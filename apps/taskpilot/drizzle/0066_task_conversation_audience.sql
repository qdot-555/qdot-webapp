-- Migration 0066: task conversation audience and direct targeting
-- Date: 2026-09-20 / 2026-10-03

ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "target_audience" text DEFAULT 'all';
ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "target_user_id" uuid REFERENCES "profiles"("user_id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "idx_task_conversation_messages_target" ON "task_conversation_messages" ("task_id", "target_audience", "target_user_id");
