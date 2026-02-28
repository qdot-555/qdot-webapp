-- Migration: Add labels and task_labels tables for task categorization
-- Date: 2026-02-28

-- ============================================================================
-- LABELS TABLE
-- Board-scoped labels (e.g. Bug, Feature, Urgent)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "labels" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "board_id" UUID NOT NULL REFERENCES "boards"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "color" TEXT,
  "position" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_labels_board" ON "labels" ("board_id");
CREATE INDEX IF NOT EXISTS "idx_labels_board_position" ON "labels" ("board_id", "position");

-- ============================================================================
-- TASK_LABELS TABLE
-- Many-to-many: tasks can have multiple labels
-- ============================================================================

CREATE TABLE IF NOT EXISTS "task_labels" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" UUID NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "label_id" UUID NOT NULL REFERENCES "labels"("id") ON DELETE CASCADE,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_task_labels_task" ON "task_labels" ("task_id");
CREATE INDEX IF NOT EXISTS "idx_task_labels_label" ON "task_labels" ("label_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_task_labels_unique" ON "task_labels" ("task_id", "label_id");
