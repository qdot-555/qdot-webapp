import { beforeEach, describe, expect, it, vi } from "vitest";

const limiterState = vi.hoisted(() => ({
  buckets: new Map<string, { count: number; resetAt: number }>(),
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

vi.mock("@/lib/auth/sync-phone-to-supabase", () => ({
  syncPhoneToSupabaseAuth: vi.fn(),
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

vi.mock("@/lib/supabase/anon", () => ({
  createSupabaseAnon: vi.fn(),
}));

import { POST as sendOtp } from "@/app/api/auth/otp/send/route";
import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import { createSupabaseAnon } from "@/lib/supabase/anon";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";
import type { NextRequest } from "next/server";

function makeReq(body: unknown, ip = "127.0.0.1"): NextRequest {
  return new Request("https://example.test/api/auth/otp/send", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-real-ip": ip,
    },
    body: JSON.stringify(body),
  }) as NextRequest;
}

describe("POST /api/auth/otp/send", () => {
  const signInWithOtp = vi.fn();

  beforeEach(() => {
    _resetRateLimitForTests();
    vi.mocked(findProfilesByPhone).mockReset();
    vi.mocked(syncPhoneToSupabaseAuth).mockReset();
    signInWithOtp.mockReset();
    vi.mocked(createSupabaseAnon).mockReturnValue({
      auth: { signInWithOtp },
    } as never);
    vi.mocked(syncPhoneToSupabaseAuth).mockResolvedValue({ ok: true });
    signInWithOtp.mockResolvedValue({ error: null });
  });

  it("uses the same success response for unknown and duplicate phone numbers", async () => {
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

    const unknown = await sendOtp(makeReq({ phone: "9876543210" }));
    const duplicate = await sendOtp(makeReq({ phone: "9876543210" }));

    expect(unknown.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(await unknown.json()).toEqual({ ok: true });
    expect(await duplicate.json()).toEqual({ ok: true });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("syncs phone and sends OTP for a registered user", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "user-1",
        email: "a@example.com",
        displayName: "Alice",
        phoneNumber: "919876543210",
        activeWorkspaceId: "ws-1",
      },
    ]);

    const res = await sendOtp(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ ok: true });
    expect(syncPhoneToSupabaseAuth).toHaveBeenCalledWith(
      "user-1",
      "9876543210"
    );
    expect(signInWithOtp).toHaveBeenCalledWith({
      phone: "+919876543210",
      options: { shouldCreateUser: false },
    });
  });
});
