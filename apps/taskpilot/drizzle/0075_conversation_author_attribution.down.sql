-- Rollback for 0075: conversation author attribution.
-- WARNING: this permanently discards attribution. Messages whose authors have since left their
-- organization (or belong to several) fall back to the inferred rules and become hidden from
-- everyone but their author again. Export first if the data may be needed:
--   COPY (SELECT id, author_org_id, author_seat, author_delegation_id
--         FROM task_conversation_messages WHERE author_seat IS NOT NULL) TO STDOUT WITH CSV HEADER;
-- The application keeps working without these columns (it checks for them at runtime).

DROP TRIGGER IF EXISTS "trg_task_conversation_messages_attribution_write_once" ON "task_conversation_messages";
DROP FUNCTION IF EXISTS "task_conversation_messages_attribution_write_once"();
ALTER TABLE "task_conversation_messages" DROP CONSTRAINT IF EXISTS "chk_task_conversation_messages_author_attribution";
ALTER TABLE "task_conversation_messages" DROP COLUMN IF EXISTS "author_delegation_id";
ALTER TABLE "task_conversation_messages" DROP COLUMN IF EXISTS "author_seat";
ALTER TABLE "task_conversation_messages" DROP COLUMN IF EXISTS "author_org_id";
