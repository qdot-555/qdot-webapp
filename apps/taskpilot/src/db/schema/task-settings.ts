import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const orgTaskSettings = pgTable(
  "org_task_settings",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id").notNull().unique(),
    defaultPriority: text("default_priority").notNull().default("medium"),
    defaultDueOffsetDays: integer("default_due_offset_days").notNull().default(3),
    autoArchiveDoneDays: integer("auto_archive_done_days").notNull().default(30),
    allowMemberBoardCreation: boolean("allow_member_board_creation").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_org_task_settings_org").on(t.orgId)]
);
