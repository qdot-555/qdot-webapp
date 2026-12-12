import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ getServerUser: vi.fn(), getUserContext: vi.fn() }));
vi.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: vi.fn(async () => ({
    ok: true,
    remaining: 59,
    resetAt: Date.now() + 60_000,
  })),
  rateLimitHeaders: vi.fn(() => ({})),
}));
vi.mock("@/lib/billing/exchange-rate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/exchange-rate")>();
  return { ...actual, lookupExchangeRate: vi.fn() };
});

import { GET } from "@/app/api/billing/exchange-rate/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { lookupExchangeRate } from "@/lib/billing/exchange-rate";
import { createMockRequest } from "./helpers/request";

function signedIn() {
  vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as Awaited<ReturnType<typeof getServerUser>>);
  vi.mocked(getUserContext).mockResolvedValue({
    activeWorkspace: { id: "ws-1", type: "organization", orgId: "org-1", role: "member" },
  } as unknown as Awaited<ReturnType<typeof getUserContext>>);
}

describe("GET /api/billing/exchange-rate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    vi.mocked(getServerUser).mockResolvedValue(null);
    const res = await GET(createMockRequest("/api/billing/exchange-rate?currency=USD"));
    expect(res.status).toBe(401);
  });

  it("validates currency and date parameters", async () => {
    signedIn();
    expect((await GET(createMockRequest("/api/billing/exchange-rate"))).status).toBe(400);
    expect((await GET(createMockRequest("/api/billing/exchange-rate?currency=123"))).status).toBe(400);
    expect(
      (await GET(createMockRequest("/api/billing/exchange-rate?currency=USD&date=2026-02-30"))).status
    ).toBe(400);
  });

  it("returns the exchange rate from Frankfurter lookup", async () => {
    signedIn();
    vi.mocked(lookupExchangeRate).mockResolvedValue({
      currency: "USD",
      base: "USD",
      quote: "INR",
      rate: "92.9699",
      date: "2026-11-20",
      source: "fbil",
    });
    const res = await GET(createMockRequest("/api/billing/exchange-rate?currency=usd&date=2026-11-29"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      currency: "USD",
      base: "USD",
      quote: "INR",
      rate: "92.9699",
      date: "2026-11-20",
      source: "fbil",
    });
    expect(lookupExchangeRate).toHaveBeenCalledWith("USD", "2026-11-29");
  });

  it("returns 502 if lookup fails", async () => {
    signedIn();
    vi.mocked(lookupExchangeRate).mockRejectedValue(new Error("timeout"));
    const res = await GET(createMockRequest("/api/billing/exchange-rate?currency=USD"));
    expect(res.status).toBe(502);
  });
});
