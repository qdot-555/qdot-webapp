ALTER TABLE "boards" ADD COLUMN "task_add_mode" text DEFAULT 'inline_and_dialog' NOT NULL;
--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_task_add_mode_check" CHECK ("task_add_mode" IN ('inline_and_dialog', 'dialog_only', 'none'));
