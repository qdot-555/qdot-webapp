ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "target_audience" text DEFAULT 'all';
ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "target_user_id" uuid;
CREATE INDEX IF NOT EXISTS "idx_task_conversation_messages_target" ON "task_conversation_messages" ("task_id", "target_audience", "target_user_id");
