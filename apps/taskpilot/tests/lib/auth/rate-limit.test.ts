import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  buckets: new Map<string, { hitCount: number; resetAt: number }>(),
  lastConflictSet: null as Record<string, unknown> | null,
}));

vi.mock("@/data/store", () => ({
  db: {
    delete: () => ({ where: async () => undefined }),
    insert: () => ({
      values: (value: { keyHash: string; resetAt: Date }) => ({
        onConflictDoUpdate: (config: { set: Record<string, unknown> }) => {
          state.lastConflictSet = config.set;
          return {
            returning: async () => {
              const now = Date.now();
              let bucket = state.buckets.get(value.keyHash);
              if (!bucket || bucket.resetAt <= now) {
                bucket = { hitCount: 0, resetAt: value.resetAt.getTime() };
              }
              bucket.hitCount += 1;
              state.buckets.set(value.keyHash, bucket);
              return [{
                hitCount: bucket.hitCount,
                resetAt: new Date(bucket.resetAt),
              }];
            },
          };
        },
      }),
    }),
  },
}));

import {
  _resetRateLimitForTests,
  extractClientIp,
  hashKey,
  rateLimit,
  rateLimitHeaders,
} from "@/lib/auth/rate-limit";

describe("auth/rate-limit", () => {
  beforeEach(() => {
    state.buckets.clear();
    state.lastConflictSet = null;
    _resetRateLimitForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("rateLimit", () => {
    it("allows requests up to the limit and rejects the next one", async () => {
      const opts = { limit: 3, windowMs: 60_000 };
      const results = [];
      for (let i = 0; i < 4; i++) {
        results.push(await rateLimit("k", opts));
      }

      expect(results.map((result) => result.ok)).toEqual([
        true,
        true,
        true,
        false,
      ]);
      expect(results[3].remaining).toBe(0);
    });

    it("resets the bucket after the window elapses", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-05-16T00:00:00Z"));
      const opts = { limit: 1, windowMs: 1_000 };

      expect((await rateLimit("k", opts)).ok).toBe(true);
      expect((await rateLimit("k", opts)).ok).toBe(false);

      vi.advanceTimersByTime(1_001);

      expect((await rateLimit("k", opts)).ok).toBe(true);
    });

    it("keeps separate hashed buckets per key", async () => {
      const opts = { limit: 1, windowMs: 60_000 };
      expect((await rateLimit("a", opts)).ok).toBe(true);
      expect((await rateLimit("b", opts)).ok).toBe(true);
      expect((await rateLimit("a", opts)).ok).toBe(false);

      const storedKeys = Array.from(state.buckets.keys());
      expect(storedKeys).toHaveLength(2);
      expect(storedKeys).toContain(await hashKey("a"));
      expect(storedKeys).toContain(await hashKey("b"));
    });

    it("does not interpolate raw Date instances in onConflictDoUpdate SQL expressions", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-19T12:45:00.000Z"));
      await rateLimit("tz-check", { limit: 5, windowMs: 60_000 });

      const conflictSet = state.lastConflictSet as {
        hitCount?: { queryChunks?: unknown[] };
        resetAt?: { queryChunks?: unknown[] };
      } | null;
      expect(conflictSet).not.toBeNull();

      const hitChunks = conflictSet?.hitCount?.queryChunks ?? [];
      const resetChunks = conflictSet?.resetAt?.queryChunks ?? [];

      expect(hitChunks.some((chunk) => chunk instanceof Date)).toBe(false);
      expect(resetChunks.some((chunk) => chunk instanceof Date)).toBe(false);
      expect(hitChunks).toContain("2026-12-19T12:45:00.000Z");
      expect(resetChunks).toContain("2026-12-19T12:45:00.000Z");
      expect(resetChunks).toContain("2026-12-19T12:46:00.000Z");
    });
  });

  describe("extractClientIp", () => {
    it("uses the trusted proxy IP and ignores caller-supplied forwarded values", () => {
      const req = new Request("https://x/", {
        headers: {
          "x-forwarded-for": "1.2.3.4, 5.6.7.8",
          "x-real-ip": "9.9.9.9",
        },
      });
      expect(extractClientIp(req)).toBe("9.9.9.9");
    });

    it('returns "unknown" when only an untrusted forwarded header is present', () => {
      const req = new Request("https://x/", {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });
      expect(extractClientIp(req)).toBe("unknown");
    });

    it("rejects malformed proxy IP values", () => {
      const req = new Request("https://x/", {
        headers: { "x-real-ip": "spoofed" },
      });
      expect(extractClientIp(req)).toBe("unknown");
    });
  });

  describe("hashKey", () => {
    it("returns a stable 64-char hex SHA-256 digest", async () => {
      const a = await hashKey("9876543210");
      const b = await hashKey("9876543210");
      expect(a).toBe(b);
      expect(a).toHaveLength(64);
      expect(a).toMatch(/^[0-9a-f]+$/);
    });

    it("produces different digests for different inputs", async () => {
      expect(await hashKey("9876543210")).not.toBe(await hashKey("9999999999"));
    });
  });

  describe("rateLimitHeaders", () => {
    it("includes Retry-After when the limiter rejected the request", () => {
      const headers = rateLimitHeaders(
        { ok: false, remaining: 0, resetAt: Date.now() + 30_000 },
        5
      );
      expect(headers["X-RateLimit-Limit"]).toBe("5");
      expect(headers["X-RateLimit-Remaining"]).toBe("0");
      expect(Number(headers["Retry-After"])).toBeGreaterThan(0);
    });

    it("omits Retry-After on a successful check", () => {
      const headers = rateLimitHeaders(
        { ok: true, remaining: 4, resetAt: Date.now() + 30_000 },
        5
      );
      expect(headers["Retry-After"]).toBeUndefined();
    });
  });
});
