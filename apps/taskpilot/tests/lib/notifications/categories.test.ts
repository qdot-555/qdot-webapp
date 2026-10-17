import { describe, expect, it } from "vitest";
import {
  notificationTypeToCategory,
  shouldDeliverBrowserPush,
} from "@/lib/notifications/categories";

describe("notification categories", () => {
  it("maps types to categories", () => {
    expect(notificationTypeToCategory("org_chat_message")).toBe("messages");
    expect(notificationTypeToCategory("task_created")).toBe("tasks");
    expect(notificationTypeToCategory("mention_description")).toBe("mentions");
    expect(notificationTypeToCategory("invitation")).toBe("invitations");
  });

  it("defaults to delivering push when prefs omitted", () => {
    expect(shouldDeliverBrowserPush("org_chat_message")).toBe(true);
    expect(shouldDeliverBrowserPush("task_created")).toBe(true);
  });

  it("honors messages-only preference", () => {
    const prefs = {
      messages: true,
      tasks: false,
      mentions: false,
      invitations: false,
    };
    expect(shouldDeliverBrowserPush("org_chat_message", prefs)).toBe(true);
    expect(shouldDeliverBrowserPush("task_created", prefs)).toBe(false);
    expect(shouldDeliverBrowserPush("mention_conversation_message", prefs)).toBe(
      false
    );
    expect(shouldDeliverBrowserPush("invitation", prefs)).toBe(false);
  });
});
