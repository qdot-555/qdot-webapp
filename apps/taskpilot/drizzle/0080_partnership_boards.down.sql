-- Rollback of 0080_partnership_boards.sql (merged boards stay merged).
DROP INDEX IF EXISTS "uq_collaboration_board_direction";
ALTER TABLE "boards" DROP COLUMN IF EXISTS "collaboration_partner_org_id";
