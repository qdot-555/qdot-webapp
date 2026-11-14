-- Migration 0080: one collaboration board per partnership direction.
-- Every task an organization shares with one partner sits on one board ("Shared with <partner>"
-- for the owner, "Shared by <owner>" for the partner) instead of a board per collaboration.
-- The board's columns belong to the partnership: both organizations add, the creator removes.
--
-- * boards.collaboration_partner_org_id: the partner of a collaboration board (NULL elsewhere).
-- * Existing collaboration boards are merged per (owner, partner): the oldest is kept; the others'
--   columns are matched by name (missing ones added), their tasks and labels moved, and the
--   emptied boards removed. Done columns stay last.
-- * At most one collaboration board per direction.
--
-- Rollback: see 0080_partnership_boards.down.sql (the merge itself is not undone).

ALTER TABLE "boards" ADD COLUMN IF NOT EXISTS "collaboration_partner_org_id" uuid
  REFERENCES "organizations"("id") ON DELETE SET NULL;

UPDATE "boards" b
SET "collaboration_partner_org_id" = d."delegated_to_org_id"
FROM "tasks" t
JOIN "task_delegations" d ON d."task_id" = t."id" AND d."parent_delegation_id" IS NULL
WHERE t."board_id" = b."id"
  AND b."kind" = 'collaboration'
  AND b."collaboration_partner_org_id" IS NULL;

DO $$
DECLARE
  pair record;
  keep_id uuid;
  other record;
  col record;
  target_col uuid;
  next_pos integer;
BEGIN
  FOR pair IN
    SELECT "org_id", "collaboration_partner_org_id" AS partner
    FROM "boards"
    WHERE "kind" = 'collaboration' AND "collaboration_partner_org_id" IS NOT NULL
    GROUP BY 1, 2
    HAVING count(*) > 1
  LOOP
    SELECT "id" INTO keep_id FROM "boards"
    WHERE "kind" = 'collaboration' AND "org_id" = pair."org_id" AND "collaboration_partner_org_id" = pair.partner
    ORDER BY "created_at", "id" LIMIT 1;

    FOR other IN
      SELECT "id" FROM "boards"
      WHERE "kind" = 'collaboration' AND "org_id" = pair."org_id" AND "collaboration_partner_org_id" = pair.partner
        AND "id" <> keep_id
    LOOP
      FOR col IN SELECT * FROM "columns" WHERE "board_id" = other."id" ORDER BY "position" LOOP
        target_col := NULL;
        SELECT "id" INTO target_col FROM "columns"
        WHERE "board_id" = keep_id AND lower("name") = lower(col."name") LIMIT 1;
        IF target_col IS NULL THEN
          SELECT coalesce(max("position"), -1) + 1 INTO next_pos FROM "columns" WHERE "board_id" = keep_id;
          INSERT INTO "columns" ("board_id", "name", "column_kind", "position", "quick_add_enabled", "created_by_org_id")
          VALUES (keep_id, col."name", col."column_kind", next_pos, false, col."created_by_org_id")
          RETURNING "id" INTO target_col;
        END IF;
        UPDATE "tasks" SET "board_id" = keep_id, "column_id" = target_col
        WHERE "board_id" = other."id" AND "column_id" = col."id";
      END LOOP;
      UPDATE "labels" SET "board_id" = keep_id WHERE "board_id" = other."id";
      DELETE FROM "boards" WHERE "id" = other."id";
    END LOOP;

    -- Done columns last, the rest in their order.
    UPDATE "columns" c SET "position" = s.rn
    FROM (
      SELECT "id", (row_number() OVER (ORDER BY ("column_kind" = 'done'), "position", "id") - 1)::int AS rn
      FROM "columns" WHERE "board_id" = keep_id
    ) s
    WHERE c."id" = s."id";
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_collaboration_board_direction"
  ON "boards" ("org_id", "collaboration_partner_org_id")
  WHERE "kind" = 'collaboration' AND "collaboration_partner_org_id" IS NOT NULL;
