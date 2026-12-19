import { isIP } from "node:net";
import { lte, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { apiRateLimitBuckets } from "@/db/schema";

const CLEANUP_INTERVAL_MS = 60_000;

let nextCleanupAt = 0;
let cleanupTask: Promise<void> | null = null;

export interface RateLimitOptions {
  /** Number of allowed requests within the window. */
  readonly limit: number;
  /** Window length in milliseconds. */
  readonly windowMs: number;
}

export interface RateLimitResult {
  /** True if the request is within the allowed budget. */
  readonly ok: boolean;
  /** Remaining requests in the current window after this call (>= 0). */
  readonly remaining: number;
  /** Epoch millis at which the window resets. */
  readonly resetAt: number;
}

async function cleanupExpiredBuckets(now: number): Promise<void> {
  if (cleanupTask) {
    await cleanupTask;
    return;
  }
  if (now < nextCleanupAt) return;

  nextCleanupAt = now + CLEANUP_INTERVAL_MS;
  cleanupTask = (async () => {
    try {
      await db
        .delete(apiRateLimitBuckets)
        .where(lte(apiRateLimitBuckets.resetAt, new Date(now)));
    } catch (error) {
      nextCleanupAt = Date.now() + CLEANUP_INTERVAL_MS;
      console.error("[rate-limit] expired bucket cleanup failed:", error);
    } finally {
      cleanupTask = null;
    }
  })();
  await cleanupTask;
}

/**
 * Atomically records a hit in Postgres so limits are shared across server
 * instances. The stored key is always a SHA-256 digest.
 */
export async function rateLimit(
  key: string,
  opts: RateLimitOptions
): Promise<RateLimitResult> {
  const now = Date.now();
  await cleanupExpiredBuckets(now);

  const keyHash = await hashKey(key);
  const resetAt = new Date(now + opts.windowMs);
  // Drizzle does not run column serializers inside raw sql`` expressions;
  // passing a Date directly makes postgres.js stringify it in the host TZ (e.g. GMT+0530),
  // which Postgres rejects. Pass explicit ISO-8601 strings cast to timestamptz.
  const nowIso = new Date(now).toISOString();
  const resetAtIso = resetAt.toISOString();
  const rows = await db
    .insert(apiRateLimitBuckets)
    .values({ keyHash, hitCount: 1, resetAt })
    .onConflictDoUpdate({
      target: apiRateLimitBuckets.keyHash,
      set: {
        hitCount: sql<number>`
          CASE
            WHEN ${apiRateLimitBuckets.resetAt} <= ${nowIso}::timestamptz THEN 1
            ELSE ${apiRateLimitBuckets.hitCount} + 1
          END
        `,
        resetAt: sql<Date>`
          CASE
            WHEN ${apiRateLimitBuckets.resetAt} <= ${nowIso}::timestamptz THEN ${resetAtIso}::timestamptz
            ELSE ${apiRateLimitBuckets.resetAt}
          END
        `,
      },
    })
    .returning({
      hitCount: apiRateLimitBuckets.hitCount,
      resetAt: apiRateLimitBuckets.resetAt,
    });

  const bucket = rows[0];
  if (!bucket) {
    throw new Error("Rate limit bucket upsert returned no row");
  }

  const effectiveResetAt = bucket.resetAt.getTime();
  const remaining = Math.max(0, opts.limit - bucket.hitCount);
  return {
    ok: bucket.hitCount <= opts.limit,
    remaining,
    resetAt: effectiveResetAt,
  };
}

/** Uses hosting-proxy headers only; caller-supplied X-Forwarded-For is ignored. */
export function extractClientIp(req: Request): string {
  for (const header of ["x-real-ip", "cf-connecting-ip", "true-client-ip"]) {
    const value = req.headers.get(header)?.trim();
    if (value && isIP(value)) return value;
  }
  return "unknown";
}

/** SHA-256 hex digest of a limiter key, including any PII-derived components. */
export async function hashKey(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const buf = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

/** Test-only: resets the best-effort cleanup schedule. */
export function _resetRateLimitForTests(): void {
  nextCleanupAt = 0;
  cleanupTask = null;
}

/** Convenience: builds standard rate-limit response headers from a result. */
export function rateLimitHeaders(
  result: RateLimitResult,
  limit: number
): Record<string, string> {
  const retryAfter = Math.max(0, Math.ceil((result.resetAt - Date.now()) / 1000));
  return {
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
    ...(result.ok ? {} : { "Retry-After": String(Math.max(1, retryAfter)) }),
  };
}
