import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { workspaces } from "./workspaces";

/**
 * Ask TaskPilot floating assistant — per-user conversation threads.
 * Not related to task_conversation_messages (human task comments).
 */
export const assistantConversations = pgTable(
  "assistant_conversations",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_assistant_conversations_user_updated").on(t.userId, t.updatedAt),
  ]
);

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => assistantConversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    body: text("body").notNull().default(""),
    payload: jsonb("payload"),
    status: text("status").notNull().default("final"),
    planExpiresAt: timestamp("plan_expires_at", { withTimezone: true }),
    clientExchangeId: uuid("client_exchange_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_assistant_messages_conversation_created").on(
      t.conversationId,
      t.createdAt,
      t.id
    ),
    uniqueIndex("uq_assistant_messages_exchange_role").on(
      t.conversationId,
      t.clientExchangeId,
      t.role
    ),
  ]
);
