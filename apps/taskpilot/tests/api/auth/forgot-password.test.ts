import { beforeEach, describe, expect, it, vi } from "vitest";

const limiterState = vi.hoisted(() => ({
  buckets: new Map<string, { count: number; resetAt: number }>(),
}));
const recovery = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
}));

vi.mock("@/lib/auth/rate-limit", () => ({
  _resetRateLimitForTests: () => limiterState.buckets.clear(),
  extractClientIp: (req: Request) =>
    req.headers.get("x-real-ip")?.trim() || "unknown",
  hashKey: async (value: string) => value,
  rateLimit: async (
    key: string,
    opts: { limit: number; windowMs: number }
  ) => {
    const now = Date.now();
    let bucket = limiterState.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
    }
    bucket.count += 1;
    limiterState.buckets.set(key, bucket);
    return {
      ok: bucket.count <= opts.limit,
      remaining: Math.max(0, opts.limit - bucket.count),
      resetAt: bucket.resetAt,
    };
  },
  rateLimitHeaders: (
    result: { ok: boolean; remaining: number; resetAt: number },
    limit: number
  ) => ({
    "X-RateLimit-Limit": String(limit),
    "X-RateLimit-Remaining": String(result.remaining),
    ...(result.ok
      ? {}
      : { "Retry-After": String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))) }),
  }),
}));

vi.mock("@/lib/auth/profile-lookup", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/auth/profile-lookup")
  >("@/lib/auth/profile-lookup");
  return {
    ...actual,
    findProfilesByPhone: vi.fn(),
  };
});

vi.mock("@/lib/invitation-tokens", () => ({
  getAppBaseUrl: () => "http://localhost:3000",
}));

vi.mock("@/lib/supabase/recovery-server", () => ({
  createSupabaseRecoveryServer: () => ({
    auth: recovery,
  }),
}));

import { POST as forgotPassword } from "@/app/api/auth/forgot-password/route";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";
import type { NextRequest } from "next/server";

function makeReq(body: unknown, ip = "127.0.0.1"): NextRequest {
  return new Request("https://example.test/api/auth/forgot-password", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-real-ip": ip,
    },
    body: JSON.stringify(body),
  }) as NextRequest;
}

describe("POST /api/auth/forgot-password", () => {
  beforeEach(() => {
    _resetRateLimitForTests();
    vi.mocked(findProfilesByPhone).mockReset();
    recovery.resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
  });

  it("returns 400 when neither email nor phone is provided", async () => {
    const res = await forgotPassword(makeReq({}));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  it("returns 400 for invalid email", async () => {
    const res = await forgotPassword(makeReq({ email: "not-an-email" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  it("sends recovery from the server without returning the account email", async () => {
    const res = await forgotPassword(
      makeReq({ email: "user@example.com", redirect: "/invite/abc" })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(recovery.resetPasswordForEmail).toHaveBeenCalledWith(
      "user@example.com",
      {
        redirectTo:
          "http://localhost:3000/reset-password?recovery=1&redirect=%2Finvite%2Fabc",
      }
    );
  });

  it("uses the same response for unknown and duplicate phone numbers", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        userId: "user-1",
        email: "a@example.com",
        displayName: null,
        phoneNumber: "919876543210",
        activeWorkspaceId: null,
      },
      {
        userId: "user-2",
        email: "b@example.com",
        displayName: null,
        phoneNumber: "919876543210",
        activeWorkspaceId: null,
      },
    ]);

    const unknown = await forgotPassword(makeReq({ phone: "9876543210" }));
    const duplicate = await forgotPassword(makeReq({ phone: "9876543210" }));

    expect(unknown.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(await unknown.json()).toEqual({ ok: true });
    expect(await duplicate.json()).toEqual({ ok: true });
    expect(recovery.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("sends recovery for a resolved phone without returning its email", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "user-1",
        email: "alice@example.com",
        displayName: "Alice",
        phoneNumber: "919876543210",
        activeWorkspaceId: "ws-1",
      },
    ]);

    const res = await forgotPassword(makeReq({ phone: "9876543210" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(recovery.resetPasswordForEmail).toHaveBeenCalledWith(
      "alice@example.com",
      { redirectTo: "http://localhost:3000/reset-password?recovery=1" }
    );
  });

  it("rate limits repeated requests from the same IP", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await forgotPassword(
        makeReq({ email: `user${i}@example.com` }, "10.0.0.9")
      );
      expect(res.status).toBe(200);
    }

    const limited = await forgotPassword(
      makeReq({ email: "extra@example.com" }, "10.0.0.9")
    );
    expect(limited.status).toBe(429);
  });
});
