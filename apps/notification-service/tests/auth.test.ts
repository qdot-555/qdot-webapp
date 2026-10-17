import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { assertDrainAuth, assertServiceAuth } from "../src/lib/auth";

function reqWithAuth(header: string | null): NextRequest {
  const headers = new Headers();
  if (header !== null) headers.set("authorization", header);
  return new NextRequest("http://notify.test/internal/v1/notifications", {
    headers,
  });
}

describe("assertServiceAuth", () => {
  const prevToken = process.env.NOTIFICATION_SERVICE_TOKEN;
  const prevCron = process.env.CRON_SECRET;

  afterEach(() => {
    if (prevToken === undefined) delete process.env.NOTIFICATION_SERVICE_TOKEN;
    else process.env.NOTIFICATION_SERVICE_TOKEN = prevToken;
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
  });

  it("rejects when token env is unset", () => {
    delete process.env.NOTIFICATION_SERVICE_TOKEN;
    expect(assertServiceAuth(reqWithAuth("Bearer secret"))).toBe(false);
  });

  it("rejects missing or wrong bearer", () => {
    process.env.NOTIFICATION_SERVICE_TOKEN = "expected-secret-token";
    expect(assertServiceAuth(reqWithAuth(null))).toBe(false);
    expect(assertServiceAuth(reqWithAuth("Bearer wrong"))).toBe(false);
    expect(assertServiceAuth(reqWithAuth("Basic expected-secret-token"))).toBe(
      false
    );
  });

  it("accepts matching bearer (trimmed)", () => {
    process.env.NOTIFICATION_SERVICE_TOKEN = "  expected-secret-token  ";
    expect(assertServiceAuth(reqWithAuth("Bearer expected-secret-token"))).toBe(
      true
    );
    expect(
      assertServiceAuth(reqWithAuth("Bearer  expected-secret-token  "))
    ).toBe(true);
  });

  it("rejects different-length tokens without throwing", () => {
    process.env.NOTIFICATION_SERVICE_TOKEN = "short";
    expect(assertServiceAuth(reqWithAuth("Bearer much-longer-token"))).toBe(
      false
    );
  });

  it("does not accept CRON_SECRET alone", () => {
    process.env.NOTIFICATION_SERVICE_TOKEN = "service-token";
    process.env.CRON_SECRET = "cron-secret";
    expect(assertServiceAuth(reqWithAuth("Bearer cron-secret"))).toBe(false);
  });
});

describe("assertDrainAuth", () => {
  const prevToken = process.env.NOTIFICATION_SERVICE_TOKEN;
  const prevCron = process.env.CRON_SECRET;

  afterEach(() => {
    if (prevToken === undefined) delete process.env.NOTIFICATION_SERVICE_TOKEN;
    else process.env.NOTIFICATION_SERVICE_TOKEN = prevToken;
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
  });

  it("rejects when neither secret is configured", () => {
    delete process.env.NOTIFICATION_SERVICE_TOKEN;
    delete process.env.CRON_SECRET;
    expect(assertDrainAuth(reqWithAuth("Bearer anything"))).toBe(false);
  });

  it("accepts NOTIFICATION_SERVICE_TOKEN", () => {
    process.env.NOTIFICATION_SERVICE_TOKEN = "service-token";
    delete process.env.CRON_SECRET;
    expect(assertDrainAuth(reqWithAuth("Bearer service-token"))).toBe(true);
    expect(assertDrainAuth(reqWithAuth("Bearer wrong"))).toBe(false);
  });

  it("accepts CRON_SECRET when set", () => {
    delete process.env.NOTIFICATION_SERVICE_TOKEN;
    process.env.CRON_SECRET = "cron-secret";
    expect(assertDrainAuth(reqWithAuth("Bearer cron-secret"))).toBe(true);
    expect(assertDrainAuth(reqWithAuth("Bearer wrong"))).toBe(false);
  });

  it("accepts either token when both are set", () => {
    process.env.NOTIFICATION_SERVICE_TOKEN = "service-token";
    process.env.CRON_SECRET = "cron-secret";
    expect(assertDrainAuth(reqWithAuth("Bearer service-token"))).toBe(true);
    expect(assertDrainAuth(reqWithAuth("Bearer cron-secret"))).toBe(true);
    expect(assertDrainAuth(reqWithAuth("Bearer other"))).toBe(false);
  });
});
