import { describe, expect, it } from "vitest";
import {
  notificationPushTag,
  pushSafeBody,
  resolveNotificationHref,
} from "@/lib/notifications/href";

describe("resolveNotificationHref", () => {
  it("prefers stored meta.href", () => {
    expect(
      resolveNotificationHref({
        type: "task_created",
        meta: { href: "/custom" },
      })
    ).toBe("/custom");
  });

  it("builds portal chat links for customers", () => {
    expect(
      resolveNotificationHref({
        type: "org_chat_message",
        entityType: "org_chat_thread",
        entityId: "t1",
        recipientKind: "customer",
        meta: { threadId: "t1" },
      })
    ).toBe("/portal?chat=t1");
  });

  it("builds staff board task links", () => {
    expect(
      resolveNotificationHref({
        type: "task_created",
        entityType: "task",
        entityId: "task-1",
        recipientKind: "member",
        meta: { boardId: "b1", taskId: "task-1" },
      })
    ).toBe("/board/b1?task=task-1");
  });

  it("builds portal board task links for customers", () => {
    expect(
      resolveNotificationHref({
        type: "task_created",
        entityType: "task",
        entityId: "task-1",
        recipientKind: "customer",
        meta: { boardId: "b1", taskId: "task-1" },
      })
    ).toBe("/portal/board/b1?task=task-1");
  });

  it("adds conversation tab for conversation notifications", () => {
    expect(
      resolveNotificationHref({
        type: "task_conversation_message",
        recipientKind: "member",
        meta: {
          boardId: "b1",
          taskId: "task-1",
          messageId: "m1",
          tab: "conversation",
        },
      })
    ).toBe("/board/b1?task=task-1&tab=conversation&message=m1");
  });

  it("builds invite links from token", () => {
    expect(
      resolveNotificationHref({
        type: "invitation",
        entityType: "invitation",
        meta: { token: "abc" },
      })
    ).toBe("/invite/abc");
  });
});

describe("notificationPushTag", () => {
  it("tags chat by thread", () => {
    expect(
      notificationPushTag({
        type: "org_chat_message",
        entityType: "org_chat_thread",
        meta: { threadId: "t1" },
      })
    ).toBe("org_chat_thread:t1");
  });
});

describe("pushSafeBody", () => {
  it("redacts conversation previews", () => {
    expect(pushSafeBody("task_conversation_message", "Secret preview")).toBe(
      "Open TaskPilot to view."
    );
  });

  it("keeps chat generic body", () => {
    expect(pushSafeBody("org_chat_message", "Open Messages to read it.")).toBe(
      "Open Messages to read it."
    );
  });
});
