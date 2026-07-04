import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { POST as forgotPassword } from "@/app/api/auth/forgot-password/route";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";
import type { NextRequest } from "next/server";

function makeReq(body: unknown, ip = "127.0.0.1"): NextRequest {
  return {
    json: async () => body,
    headers: new Headers({ "x-forwarded-for": ip }),
  } as unknown as NextRequest;
}

describe("POST /api/auth/forgot-password", () => {
  beforeEach(() => {
    _resetRateLimitForTests();
    vi.mocked(findProfilesByPhone).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 400 when neither email nor phone is provided", async () => {
    const res = await forgotPassword(makeReq({}));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.ok).toBe(false);
  });

  it("returns 400 for invalid email", async () => {
    const res = await forgotPassword(makeReq({ email: "not-an-email" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.ok).toBe(false);
  });

  it("returns sendTo and redirectTo for email so the browser can start PKCE", async () => {
    const res = await forgotPassword(
      makeReq({ email: "user@example.com" })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      sendTo: "user@example.com",
      redirectTo: "http://localhost:3000/reset-password?recovery=1",
    });
  });

  it("preserves a safe post-reset redirect in redirectTo", async () => {
    const res = await forgotPassword(
      makeReq({
        email: "user@example.com",
        redirect: "/invite/abc",
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.redirectTo).toBe(
      "http://localhost:3000/reset-password?recovery=1&redirect=%2Finvite%2Fabc"
    );
  });

  it("ignores open-redirect attempts in redirect param", async () => {
    const res = await forgotPassword(
      makeReq({
        email: "user@example.com",
        redirect: "https://evil.example",
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.redirectTo).toBe(
      "http://localhost:3000/reset-password?recovery=1"
    );
  });

  it("returns sendTo null when phone is unknown (anti-enumeration)", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([]);

    const res = await forgotPassword(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.sendTo).toBeNull();
  });

  it("returns 409 when phone matches multiple profiles", async () => {
    vi.mocked(findProfilesByPhone).mockResolvedValue([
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

    const res = await forgotPassword(makeReq({ phone: "9876543210" }));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe("duplicate_phone");
  });

  it("resolves phone to email for the browser send step", async () => {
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
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.sendTo).toBe("alice@example.com");
    expect(body.redirectTo).toBe(
      "http://localhost:3000/reset-password?recovery=1"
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
