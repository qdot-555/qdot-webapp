import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";

describe("cron auth", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts the configured bearer secret", () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    vi.stubEnv("NODE_ENV", "production");

    const req = new NextRequest("https://example.com/api/cron/test", {
      headers: { authorization: "Bearer top-secret" },
    });

    expect(isCronAuthorized(req)).toBe(true);
  });

  it("rejects an incorrect bearer secret", () => {
    vi.stubEnv("CRON_SECRET", "top-secret");
    vi.stubEnv("NODE_ENV", "production");

    const req = new NextRequest("https://example.com/api/cron/test", {
      headers: { authorization: "Bearer wrong-secret" },
    });

    expect(isCronAuthorized(req)).toBe(false);
  });

  it("fails closed when the production secret is missing", () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("NODE_ENV", "production");

    const req = new NextRequest("https://example.com/api/cron/test?test=1");

    expect(isCronAuthorized(req)).toBe(false);
  });

  it("allows the test query only outside production", () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("NODE_ENV", "development");

    const req = new NextRequest("https://example.com/api/cron/test?test=1");

    expect(isCronAuthorized(req)).toBe(true);
  });
});
