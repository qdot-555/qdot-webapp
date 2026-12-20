import { afterAll, describe, expect, it } from "vitest";
import { openTestDb } from "./race-db";

// The rate limiter's upsert compares timestamps inside a sql`` fragment. Raw Date values there
// failed with postgres-js ("argument must be of type string … Received an instance of Date"),
// so every rate-limited route returned 500. This runs the real query against PostgreSQL.
const db = openTestDb();
afterAll(() => db.end());

describe("rateLimit (real PostgreSQL)", () => {
  it("counts hits in one window and refuses past the limit", async () => {
    const { rateLimit } = await import("@/lib/auth/rate-limit");
    const key = `test:${crypto.randomUUID()}`;
    const opts = { limit: 2, windowMs: 60_000 };
    const a = await rateLimit(key, opts);
    const b = await rateLimit(key, opts);
    const c = await rateLimit(key, opts);
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, false]);
    expect([a.remaining, b.remaining, c.remaining]).toEqual([1, 0, 0]);
    expect(c.resetAt).toBe(a.resetAt);
  });

  it("starts a new window once the old one has ended", async () => {
    const { rateLimit } = await import("@/lib/auth/rate-limit");
    const key = `test:${crypto.randomUUID()}`;
    expect((await rateLimit(key, { limit: 1, windowMs: 1 })).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    const next = await rateLimit(key, { limit: 1, windowMs: 60_000 });
    expect(next.ok).toBe(true);
    expect(next.remaining).toBe(0);
  });
});
