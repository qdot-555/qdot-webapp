import { afterEach, describe, expect, it } from "vitest";
import {
  isAllowedPushEndpoint,
  isBlockedPushHost,
} from "@/lib/push/endpoint";

describe("isAllowedPushEndpoint (taskpilot mirror)", () => {
  const prev = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = prev;
  });

  it("allows FCM / Mozilla / Apple / Windows gateways", () => {
    process.env.NODE_ENV = "production";
    expect(
      isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")
    ).toBe(true);
    expect(
      isAllowedPushEndpoint(
        "https://updates.push.services.mozilla.com/wpush/v2/x"
      )
    ).toBe(true);
    expect(
      isAllowedPushEndpoint("https://web.push.apple.com/push/v1/x")
    ).toBe(true);
    expect(
      isAllowedPushEndpoint("https://db5.notify.windows.com/?token=x")
    ).toBe(true);
  });

  it("rejects SSRF-style endpoints", () => {
    process.env.NODE_ENV = "production";
    expect(isAllowedPushEndpoint("https://169.254.169.254/")).toBe(false);
    expect(isAllowedPushEndpoint("https://10.0.0.1/push")).toBe(false);
    expect(isAllowedPushEndpoint("http://localhost/push")).toBe(false);
    expect(isBlockedPushHost("192.168.0.1")).toBe(true);
  });
});
