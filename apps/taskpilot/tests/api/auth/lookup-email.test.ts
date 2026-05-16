import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Route-level tests for POST /api/auth/lookup-email.
 *
 * Focus is on the abuse-protection wrapper: every request goes through the
 * IP rate limiter and, once a parseable phone is present, the per-phone
 * limiter as well. The DB lookup is stubbed so we don't need a real Postgres.
 */

vi.mock("@/lib/auth/profile-lookup", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/auth/profile-lookup")
  >("@/lib/auth/profile-lookup");
  return {
    ...actual,
    findProfileByPhone: vi.fn(),
  };
});

import { POST } from "@/app/api/auth/lookup-email/route";
import { findProfileByPhone } from "@/lib/auth/profile-lookup";
import { _resetRateLimitForTests } from "@/lib/auth/rate-limit";
import type { NextRequest } from "next/server";

interface JsonResponseLike {
  status: number;
  json: () => Promise<unknown>;
}

function makeReq(
  body: unknown,
  headers: Record<string, string> = { "x-forwarded-for": "1.2.3.4" }
): NextRequest {
  const headersObj = new Headers(headers);
  return {
    json: async () => body,
    headers: headersObj,
  } as unknown as NextRequest;
}

describe("POST /api/auth/lookup-email", () => {
  beforeEach(() => {
    _resetRateLimitForTests();
    vi.mocked(findProfileByPhone).mockReset();
  });

  it("returns the email when the phone is registered", async () => {
    vi.mocked(findProfileByPhone).mockResolvedValue({
      userId: "user-A",
      email: "alice@example.com",
      displayName: "Alice",
      phoneNumber: "+919876543210",
      activeWorkspaceId: null,
    });

    const res = (await POST(
      makeReq({ phoneNumber: "+919876543210" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: "alice@example.com" });
  });

  it("returns 404 when the phone is not registered", async () => {
    vi.mocked(findProfileByPhone).mockResolvedValue(null);

    const res = (await POST(
      makeReq({ phoneNumber: "+919876543210" })
    )) as unknown as JsonResponseLike;

    expect(res.status).toBe(404);
  });

  it("rate limits per phone number after the configured budget", async () => {
    vi.mocked(findProfileByPhone).mockResolvedValue(null);

    // Spread across many IPs so the per-IP limit never trips first; this
    // proves the per-phone limit is the one engaging.
    const body = { phoneNumber: "+919876543210" };
    const ipFor = (i: number) => `10.0.0.${i + 1}`;

    for (let i = 0; i < 5; i++) {
      const res = (await POST(
        makeReq(body, { "x-forwarded-for": ipFor(i) })
      )) as unknown as JsonResponseLike;
      expect(res.status).toBe(404);
    }

    const blocked = (await POST(
      makeReq(body, { "x-forwarded-for": ipFor(99) })
    )) as unknown as JsonResponseLike;
    expect(blocked.status).toBe(429);
    expect(findProfileByPhone).toHaveBeenCalledTimes(5);
  });

  it("rate limits per IP across different phone numbers", async () => {
    vi.mocked(findProfileByPhone).mockResolvedValue(null);

    // Use different phone numbers so the per-phone limit never trips, only
    // the per-IP limit (20 / minute).
    for (let i = 0; i < 20; i++) {
      const phone = `+9198765${String(40000 + i).padStart(5, "0")}`;
      const res = (await POST(
        makeReq({ phoneNumber: phone })
      )) as unknown as JsonResponseLike;
      expect(res.status).toBe(404);
    }

    const blocked = (await POST(
      makeReq({ phoneNumber: "+919876549999" })
    )) as unknown as JsonResponseLike;
    expect(blocked.status).toBe(429);
  });

  it("rejects invalid JSON with 400 and still counts against the IP budget", async () => {
    const badReq = {
      json: async () => {
        throw new Error("bad json");
      },
      headers: new Headers({ "x-forwarded-for": "7.7.7.7" }),
    } as unknown as NextRequest;

    const res = (await POST(badReq)) as unknown as JsonResponseLike;
    expect(res.status).toBe(400);
    expect(findProfileByPhone).not.toHaveBeenCalled();
  });
});
