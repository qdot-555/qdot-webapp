-- Archive accepted invitations by default; allow archiving pending invites.
ALTER TABLE "invitations" ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS "idx_invitations_org_archived" ON "invitations" ("org_id", "archived_at");

UPDATE "invitations"
SET "archived_at" = COALESCE("accepted_at", NOW())
WHERE "status" = 'accepted'
  AND "archived_at" IS NULL;
