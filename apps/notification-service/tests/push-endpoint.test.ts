import { afterEach, describe, expect, it } from "vitest";
import {
  isAllowedPushEndpoint,
  isBlockedPushHost,
} from "../src/lib/push-endpoint";

describe("isAllowedPushEndpoint", () => {
  const prev = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = prev;
  });

  it("allows known Web Push gateways over https", () => {
    process.env.NODE_ENV = "production";
    expect(
      isAllowedPushEndpoint(
        "https://fcm.googleapis.com/fcm/send/abc123"
      )
    ).toBe(true);
    expect(
      isAllowedPushEndpoint(
        "https://updates.push.services.mozilla.com/wpush/v2/token"
      )
    ).toBe(true);
    expect(
      isAllowedPushEndpoint("https://web.push.apple.com/push/v1/token")
    ).toBe(true);
    expect(
      isAllowedPushEndpoint(
        "https://db5.notify.windows.com/?token=abc"
      )
    ).toBe(true);
    expect(
      isAllowedPushEndpoint("https://wns.windows.com/push/token")
    ).toBe(true);
  });

  it("rejects arbitrary https hosts and private IPs", () => {
    process.env.NODE_ENV = "production";
    expect(isAllowedPushEndpoint("https://evil.test/push")).toBe(false);
    expect(
      isAllowedPushEndpoint("https://169.254.169.254/latest/meta-data")
    ).toBe(false);
    expect(isAllowedPushEndpoint("https://127.0.0.1/push")).toBe(false);
    expect(isAllowedPushEndpoint("https://10.0.0.5/push")).toBe(false);
    expect(isAllowedPushEndpoint("https://192.168.1.1/push")).toBe(false);
    expect(isAllowedPushEndpoint("https://172.16.0.1/push")).toBe(false);
    expect(isAllowedPushEndpoint("https://localhost/push")).toBe(false);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/x")).toBe(
      false
    );
  });

  it("allows http localhost only outside production", () => {
    process.env.NODE_ENV = "development";
    expect(isAllowedPushEndpoint("http://127.0.0.1/push")).toBe(true);
    expect(isAllowedPushEndpoint("http://localhost/push")).toBe(true);
    expect(isAllowedPushEndpoint("http://evil.test/push")).toBe(false);

    process.env.NODE_ENV = "production";
    expect(isAllowedPushEndpoint("http://127.0.0.1/push")).toBe(false);
    expect(isAllowedPushEndpoint("http://localhost/push")).toBe(false);
  });

  it("classifies blocked hosts", () => {
    expect(isBlockedPushHost("169.254.169.254")).toBe(true);
    expect(isBlockedPushHost("127.0.0.1")).toBe(true);
    expect(isBlockedPushHost("10.1.2.3")).toBe(true);
    expect(isBlockedPushHost("172.31.255.255")).toBe(true);
    expect(isBlockedPushHost("172.32.0.1")).toBe(false);
    expect(isBlockedPushHost("fcm.googleapis.com")).toBe(false);
  });
});
