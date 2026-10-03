import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizations } from "./organizations";
import { customers } from "./customers";

/**
 * Org people messaging — DMs, member groups, customer support threads.
 * Separate from assistant_* (AI) and task_conversation_* (task comments).
 */
export const orgChatThreads = pgTable(
  "org_chat_threads",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title"),
    dmPairKey: text("dm_pair_key"),
    createdByUserId: uuid("created_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_org_chat_threads_org_last").on(t.orgId, t.lastMessageAt),
    uniqueIndex("uq_org_chat_threads_dm_pair")
      .on(t.orgId, t.dmPairKey)
      .where(sql`${t.dmPairKey} IS NOT NULL`),
  ]
);

export const orgChatParticipants = pgTable(
  "org_chat_participants",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => orgChatThreads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    participantKind: text("participant_kind").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_org_chat_participants_thread_user").on(t.threadId, t.userId),
    index("idx_org_chat_participants_user").on(t.userId),
    uniqueIndex("uq_org_chat_customer_participant")
      .on(t.customerId)
      .where(
        sql`${t.participantKind} = 'customer' AND ${t.customerId} IS NOT NULL`
      ),
  ]
);

export const orgChatMessages = pgTable(
  "org_chat_messages",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => orgChatThreads.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_org_chat_messages_thread_created").on(t.threadId, t.createdAt, t.id),
  ]
);

/** Heartbeat presence — Next.js only. Not published to Realtime. */
export const orgChatPresence = pgTable(
  "org_chat_presence",
  {
    userId: uuid("user_id").notNull(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.orgId] }),
    index("idx_org_chat_presence_org_seen").on(t.orgId, t.lastSeenAt),
  ]
);

/**
 * Per-recipient delivery / read for ticks.
 * delivered_at set on send (server commit); read_at when recipient marks thread read.
 */
export const orgChatMessageReceipts = pgTable(
  "org_chat_message_receipts",
  {
    messageId: uuid("message_id")
      .notNull()
      .references(() => orgChatMessages.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => orgChatThreads.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.messageId, t.userId] }),
    index("idx_org_chat_receipts_thread_user").on(t.threadId, t.userId),
    index("idx_org_chat_receipts_message").on(t.messageId),
  ]
);
