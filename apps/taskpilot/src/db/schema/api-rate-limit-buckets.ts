import { integer, pgTable, text, timestamp, index } from "drizzle-orm/pg-core";

export const apiRateLimitBuckets = pgTable(
  "api_rate_limit_buckets",
  {
    keyHash: text("key_hash").primaryKey(),
    hitCount: integer("hit_count").notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("idx_api_rate_limit_buckets_reset_at").on(table.resetAt)]
);
