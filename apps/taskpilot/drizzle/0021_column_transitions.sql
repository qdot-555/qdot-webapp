-- Migration: Add column_transitions table for board workflow configuration
-- Date: 2026-03-14

-- ============================================================================
-- COLUMN_TRANSITIONS TABLE
-- Defines allowed task moves between columns (from_column -> to_column)
-- Empty = no workflow configured = all moves allowed
-- ============================================================================

CREATE TABLE IF NOT EXISTS "column_transitions" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "board_id" UUID NOT NULL REFERENCES "boards"("id") ON DELETE CASCADE,
  "from_column_id" UUID NOT NULL REFERENCES "columns"("id") ON DELETE CASCADE,
  "to_column_id" UUID NOT NULL REFERENCES "columns"("id") ON DELETE CASCADE,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "column_transitions_no_self" CHECK ("from_column_id" != "to_column_id")
);

CREATE INDEX IF NOT EXISTS "idx_column_transitions_board" ON "column_transitions" ("board_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_column_transitions_unique" ON "column_transitions" ("board_id", "from_column_id", "to_column_id");
