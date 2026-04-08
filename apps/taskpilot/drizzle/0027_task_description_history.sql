CREATE TABLE "task_description_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"edited_by_user_id" uuid NOT NULL,
	"previous_text" text,
	"next_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task_description_history" ADD CONSTRAINT "task_description_history_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_task_description_history_task" ON "task_description_history" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "idx_task_description_history_task_created" ON "task_description_history" USING btree ("task_id","created_at");--> statement-breakpoint
CREATE TABLE "task_description_attachment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"description_history_id" uuid NOT NULL,
	"storage_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text,
	"size_bytes" integer NOT NULL,
	"uploaded_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task_description_attachment" ADD CONSTRAINT "task_description_attachment_description_history_id_task_description_history_id_fk" FOREIGN KEY ("description_history_id") REFERENCES "public"."task_description_history"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_task_description_attachment_history" ON "task_description_attachment" USING btree ("description_history_id");
