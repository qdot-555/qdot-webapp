-- Migration: Add recurrence columns to tasks for recurring task support
-- Recurrence: template tasks have recurrenceType set, recurrenceTemplateId null

ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrence_type" TEXT;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrence_config" JSONB;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrence_template_id" UUID;
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "recurrence_last_generated_at" TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS "idx_tasks_recurrence_template" ON "tasks" ("recurrence_template_id");
CREATE INDEX IF NOT EXISTS "idx_tasks_recurrence_type" ON "tasks" ("recurrence_type");
