-- Rollback of 0084_org_link_invited_email.sql
ALTER TABLE "org_delegation_links" DROP COLUMN IF EXISTS "invited_email";
