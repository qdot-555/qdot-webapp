import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const workloadCapacityProfiles = pgTable(
  "workload_capacity_profiles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    workspaceId: uuid("workspace_id").notNull(),
    userId: uuid("user_id").notNull(),
    /**
     * Current capacity unit is task slots per week. This keeps the first version
     * grounded in the data we already have while leaving room for worklog hours later.
     */
    weeklyTaskCapacity: integer("weekly_task_capacity").notNull().default(12),
    availabilityPercent: integer("availability_percent").notNull().default(100),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_workload_capacity_workspace").on(t.workspaceId),
    index("idx_workload_capacity_user").on(t.userId),
    uniqueIndex("idx_workload_capacity_workspace_user").on(t.workspaceId, t.userId),
  ]
);
