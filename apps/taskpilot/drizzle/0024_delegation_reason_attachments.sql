ALTER TABLE "task_delegation_history" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "task_delegation_history" ADD COLUMN "related_changes" jsonb;--> statement-breakpoint
CREATE TABLE "task_delegation_attachment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"delegation_history_id" uuid NOT NULL,
	"storage_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text,
	"size_bytes" integer NOT NULL,
	"uploaded_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task_delegation_attachment" ADD CONSTRAINT "task_delegation_attachment_delegation_history_id_task_delegation_history_id_fk" FOREIGN KEY ("delegation_history_id") REFERENCES "public"."task_delegation_history"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_task_delegation_attachment_history" ON "task_delegation_attachment" USING btree ("delegation_history_id");
