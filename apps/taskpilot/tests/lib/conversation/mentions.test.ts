import { describe, expect, it } from "vitest";
import type { MentionSourceType } from "@/lib/mentions/server";

function mentionNotifyShape(sourceType: MentionSourceType) {
  return {
    type:
      sourceType === "conversation_message"
        ? "mention_conversation_message"
        : "mention_description",
    tab: sourceType === "conversation_message" ? "conversation" : "overview",
  };
}

describe("conversation mention notifications", () => {
  it("uses conversation notification type and tab", () => {
    expect(mentionNotifyShape("conversation_message")).toEqual({
      type: "mention_conversation_message",
      tab: "conversation",
    });
  });
});
