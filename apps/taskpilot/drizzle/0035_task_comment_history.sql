CREATE TABLE IF NOT EXISTS "task_comment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"comment_id" uuid,
	"edited_by_user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"previous_body" text,
	"next_body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_task_comment_history_task" ON "task_comment_history" USING btree ("task_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_task_comment_history_task_created" ON "task_comment_history" USING btree ("task_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_task_comment_history_comment" ON "task_comment_history" USING btree ("comment_id");
