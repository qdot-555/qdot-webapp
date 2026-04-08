CREATE TABLE "task_delegation_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"from_assignee_user_id" uuid,
	"to_assignee_user_id" uuid,
	"delegated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_task_delegation_history_task" ON "task_delegation_history" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_delegation_history_task_created" ON "task_delegation_history" USING btree ("task_id","created_at");
