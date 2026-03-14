import { pgTable, uuid, text, timestamp, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { workspaceTypeEnum } from "./enums";

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    type: workspaceTypeEnum("type").notNull(),
    ownerUserId: uuid("owner_user_id"),
    orgId: uuid("org_id"),
    name: text("name").notNull(),
    slug: text("slug").unique(),
    description: text("description"),
    iconUrl: text("icon_url"),
    settings: jsonb("settings").default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_workspaces_owner").on(t.ownerUserId),
    index("idx_workspaces_org").on(t.orgId),
    uniqueIndex("idx_workspaces_slug").on(t.slug),
    index("idx_workspaces_type").on(t.type),
  ]
);
