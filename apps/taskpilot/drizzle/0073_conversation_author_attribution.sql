-- Migration 0073: conversation author attribution.
-- Records, on each message, the position its author wrote from: the organization they acted
-- for, the kind of seat, and (for a collaborator organization) the delegation edge. Set by the
-- server when the message is written (lib/conversation/attribution.ts), never from the client.
--
-- * Nullable: NULL means a legacy message, judged by the inferred rules, which fail closed
--   when the author's position cannot be established.
-- * No foreign keys, like author_user_id: deleting an organization or a member must not erase
--   the attribution of messages that remain on other organizations' tasks. Delegation rows are
--   kept (revoked, never deleted) and go only with their task, as do these messages.
-- * Write-once: once set, the attribution cannot be changed or cleared (trigger below), so a
--   later role change, member removal or delegation change never rewrites authorship.
-- * No index: visibility is evaluated per task in the application; the existing
--   (task_id, created_at, id) index serves every query.
--
-- Rollback (loses information): see 0073_conversation_author_attribution.down.sql.

ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "author_org_id" uuid;
ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "author_seat" text;
ALTER TABLE "task_conversation_messages" ADD COLUMN IF NOT EXISTS "author_delegation_id" uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_task_conversation_messages_author_attribution') THEN
    ALTER TABLE "task_conversation_messages"
      ADD CONSTRAINT "chk_task_conversation_messages_author_attribution" CHECK (
        ("author_seat" IS NULL AND "author_org_id" IS NULL AND "author_delegation_id" IS NULL)
        OR ("author_seat" = 'delegate' AND "author_org_id" IS NOT NULL AND "author_delegation_id" IS NOT NULL)
        OR ("author_seat" IN ('owner', 'legacy', 'customer') AND "author_org_id" IS NOT NULL AND "author_delegation_id" IS NULL)
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION "task_conversation_messages_attribution_write_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."author_seat" IS NOT NULL AND (
       NEW."author_seat" IS DISTINCT FROM OLD."author_seat"
    OR NEW."author_org_id" IS DISTINCT FROM OLD."author_org_id"
    OR NEW."author_delegation_id" IS DISTINCT FROM OLD."author_delegation_id"
  ) THEN
    RAISE EXCEPTION 'conversation author attribution is write-once (message %)', OLD."id";
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS "trg_task_conversation_messages_attribution_write_once" ON "task_conversation_messages";
CREATE TRIGGER "trg_task_conversation_messages_attribution_write_once"
  BEFORE UPDATE OF "author_seat", "author_org_id", "author_delegation_id" ON "task_conversation_messages"
  FOR EACH ROW EXECUTE FUNCTION "task_conversation_messages_attribution_write_once"();
