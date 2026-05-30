/**
 * Small in-memory, fixed-window rate limiter.
 *
 * Intended for endpoints where a single Node process is the only enforcement
 * point (e.g. abuse protection for an unauthenticated lookup). The window is
 * fixed rather than sliding to keep the implementation tiny and predictable;
 * the trade-off is acceptable for the modest limits we care about here.
 *
 * For multi-instance / serverless deployments where each instance keeps its
 * own map, the same key may be allowed `limit * instances` requests per
 * window. Swap in a Redis (or similar) backed implementation behind this
 * interface when that becomes a concern.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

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

/**
 * Records a hit against `key` and returns whether it is within the budget.
 * Always counts the current request so callers do not need to track state.
 */
export function rateLimit(
  key: string,
  opts: RateLimitOptions
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + opts.windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { ok: true, remaining: Math.max(0, opts.limit - 1), resetAt };
  }
  existing.count += 1;
  if (existing.count > opts.limit) {
    return { ok: false, remaining: 0, resetAt: existing.resetAt };
  }
  return {
    ok: true,
    remaining: Math.max(0, opts.limit - existing.count),
    resetAt: existing.resetAt,
  };
}

/**
 * Best-effort client IP extraction from standard proxy headers. Falls back to
 * a constant so the limiter still applies a single global budget if nothing
 * else is available.
 */
export function extractClientIp(req: Request): string {
  const headers = req.headers;
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    headers.get("x-real-ip") ||
    headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

/**
 * SHA-256 hex digest of `value`. Use for keying limiters on PII (phone, email)
 * without keeping the raw value in memory.
 */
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

/** Test-only: clears all buckets so tests do not leak state across runs. */
export function _resetRateLimitForTests(): void {
  buckets.clear();
}

/**
 * Convenience: builds standard rate-limit response headers from a result.
 */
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
