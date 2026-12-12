CREATE TABLE IF NOT EXISTS "api_rate_limit_buckets" (
  "key_hash" text PRIMARY KEY,
  "hit_count" integer NOT NULL CHECK ("hit_count" > 0),
  "reset_at" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_api_rate_limit_buckets_reset_at"
  ON "api_rate_limit_buckets" ("reset_at");

ALTER TABLE "api_rate_limit_buckets" ENABLE ROW LEVEL SECURITY;
