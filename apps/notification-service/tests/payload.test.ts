import { describe, expect, it } from "vitest";
import {
  isSameAppRelativeHref,
  notificationPushTag,
  pushSafeBody,
  resolveHref,
  resolvePushHref,
} from "../src/lib/payload";

describe("notification-service payload helpers", () => {
  it("prefers meta.href", () => {
    expect(resolveHref({ meta: { href: "/portal?chat=1" } })).toBe(
      "/portal?chat=1"
    );
  });

  it("redacts invite tokens from push href", () => {
    expect(
      resolvePushHref({
        type: "invitation",
        meta: { href: "/invite/secret-token", token: "secret-token" },
      })
    ).toBe("/dashboard");
    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "/invite/leaked" },
      })
    ).toBe("/dashboard");
    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "/board/b1?task=t1" },
      })
    ).toBe("/board/b1?task=t1");
  });

  it("rejects absolute and protocol-relative push hrefs", () => {
    expect(isSameAppRelativeHref("/dashboard")).toBe(true);
    expect(isSameAppRelativeHref("//evil.test/phish")).toBe(false);
    expect(isSameAppRelativeHref("https://evil.test/x")).toBe(false);

    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "https://evil.test/phish" },
      })
    ).toBe("/dashboard");
    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "http://evil.test/phish" },
      })
    ).toBe("/dashboard");
    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "//evil.test/phish" },
      })
    ).toBe("/dashboard");
    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "javascript:alert(1)" },
      })
    ).toBe("/dashboard");
    expect(
      resolvePushHref({
        type: "task_created",
        meta: { href: "data:text/html,hi" },
      })
    ).toBe("/dashboard");
  });

  it("redacts conversation bodies for push", () => {
    expect(pushSafeBody("task_conversation_message", "secret")).toBe(
      "Open TaskPilot to view."
    );
  });

  it("tags by task id", () => {
    expect(
      notificationPushTag({
        type: "task_created",
        entityType: "task",
        entityId: "t1",
        meta: { taskId: "t1" },
      })
    ).toBe("task:t1");
  });
});
