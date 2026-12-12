import { beforeEach, describe, expect, it, vi } from "vitest";

const limiterState = vi.hoisted(() => ({
  buckets: new Map<string, { count: number; resetAt: number }>(),
}));
const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
}));

vi.mock("@/lib/auth/rate-limit", () => ({
  extractClientIp: (req: Request) =>
    req.headers.get("x-real-ip")?.trim() || "unknown",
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
  rateLimitHeaders: () => ({}),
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

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServer: async () => ({ auth }),
}));

import { POST as passwordLogin } from "@/app/api/auth/password-login/route";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import type { NextRequest } from "next/server";

function makeReq(body: unknown): NextRequest {
  return new Request("https://example.test/api/auth/password-login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-real-ip": "127.0.0.1",
    },
    body: JSON.stringify(body),
  }) as NextRequest;
}

describe("POST /api/auth/password-login", () => {
  beforeEach(() => {
    limiterState.buckets.clear();
    vi.mocked(findProfilesByPhone).mockReset();
    auth.signInWithPassword.mockReset();
  });

  it("does not distinguish an unknown phone from invalid credentials", async () => {
    vi.mocked(findProfilesByPhone)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          userId: "user-1",
          email: "alice@example.com",
          displayName: "Alice",
          phoneNumber: "919876543210",
          activeWorkspaceId: null,
        },
      ]);
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { status: 400, code: "invalid_credentials" },
    });

    const unknown = await passwordLogin(
      makeReq({ type: "phone", identifier: "9876543210", password: "secret" })
    );
    const invalid = await passwordLogin(
      makeReq({ type: "phone", identifier: "9876543210", password: "secret" })
    );

    expect(unknown.status).toBe(401);
    expect(invalid.status).toBe(401);
    const unknownBody = await unknown.json();
    const invalidBody = await invalid.json();
    expect(unknownBody).toEqual(invalidBody);
    expect(unknownBody).toEqual({
      ok: false,
      error: "Invalid email/phone or password",
    });
  });

  it("resolves phone internally and returns no account details on success", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([
      {
        userId: "user-1",
        email: "alice@example.com",
        displayName: "Alice",
        phoneNumber: "919876543210",
        activeWorkspaceId: "workspace-1",
      },
    ]);
    auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const res = await passwordLogin(
      makeReq({ type: "phone", identifier: "9876543210", password: "secret" })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "alice@example.com",
      password: "secret",
    });
  });
});
