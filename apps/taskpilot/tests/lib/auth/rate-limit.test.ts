import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetRateLimitForTests,
  extractClientIp,
  hashKey,
  rateLimit,
  rateLimitHeaders,
} from "@/lib/auth/rate-limit";

describe("auth/rate-limit", () => {
  beforeEach(() => {
    _resetRateLimitForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("rateLimit", () => {
    it("allows requests up to the limit and rejects the next one", () => {
      const opts = { limit: 3, windowMs: 60_000 };
      const a = rateLimit("k", opts);
      const b = rateLimit("k", opts);
      const c = rateLimit("k", opts);
      const d = rateLimit("k", opts);

      expect([a.ok, b.ok, c.ok, d.ok]).toEqual([true, true, true, false]);
      expect(d.remaining).toBe(0);
    });

    it("resets the bucket after the window elapses", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-05-16T00:00:00Z"));
      const opts = { limit: 1, windowMs: 1_000 };

      expect(rateLimit("k", opts).ok).toBe(true);
      expect(rateLimit("k", opts).ok).toBe(false);

      vi.advanceTimersByTime(1_001);

      expect(rateLimit("k", opts).ok).toBe(true);
    });

    it("keeps separate buckets per key", () => {
      const opts = { limit: 1, windowMs: 60_000 };
      expect(rateLimit("a", opts).ok).toBe(true);
      expect(rateLimit("b", opts).ok).toBe(true);
      expect(rateLimit("a", opts).ok).toBe(false);
    });
  });

  describe("extractClientIp", () => {
    it("prefers x-forwarded-for first entry", () => {
      const req = new Request("https://x/", {
        headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
      });
      expect(extractClientIp(req)).toBe("1.2.3.4");
    });

    it("falls back to x-real-ip", () => {
      const req = new Request("https://x/", {
        headers: { "x-real-ip": "9.9.9.9" },
      });
      expect(extractClientIp(req)).toBe("9.9.9.9");
    });

    it('returns "unknown" when no proxy header is present', () => {
      const req = new Request("https://x/");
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
