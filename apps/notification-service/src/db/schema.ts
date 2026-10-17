import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    recipientUserId: uuid("recipient_user_id").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    meta: jsonb("meta"),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_notifications_recipient").on(t.recipientUserId),
    index("idx_notifications_recipient_read").on(t.recipientUserId, t.readAt),
    index("idx_notifications_recipient_archived").on(t.recipientUserId, t.archivedAt),
    uniqueIndex("uq_notifications_recipient_dedupe")
      .on(t.recipientUserId, t.dedupeKey)
      .where(sql`${t.dedupeKey} IS NOT NULL`),
  ]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id").notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("idx_push_subscriptions_endpoint").on(t.endpoint),
    index("idx_push_subscriptions_user").on(t.userId),
  ]
);

export const notificationOutbox = pgTable(
  "notification_outbox",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    notificationId: uuid("notification_id").notNull(),
    recipientUserId: uuid("recipient_user_id").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastError: text("last_error"),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_notification_outbox_claim").on(t.status, t.nextRunAt),
    index("idx_notification_outbox_notification").on(t.notificationId),
    index("idx_notification_outbox_lease")
      .on(t.status, t.lockedUntil)
      .where(sql`${t.status} = 'processing'`),
  ]
);
