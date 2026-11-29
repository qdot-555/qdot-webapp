-- Migration 0084: remember the email a partnership request was sent to.
--
-- When an organization adds a collaborator by email and that person already belongs to an
-- organization, the request goes to their organization (org_delegation_links). The email was
-- used only to find it and then forgotten, so the sender's "Awaiting acceptance" row could not
-- show who it was sent to. It is shown only to the organization that sent the request (it typed
-- it); the other organization's name stays hidden until it accepts.
--
-- Rollback: see 0084_org_link_invited_email.down.sql

ALTER TABLE "org_delegation_links" ADD COLUMN IF NOT EXISTS "invited_email" text;
