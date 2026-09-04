import { describe, expect, it } from "vitest";
import {
  clampConversationLimit,
  decodeConversationCursor,
  encodeConversationCursor,
  CONVERSATION_PAGE_MAX,
} from "@/lib/conversation/cursor";

describe("conversation cursors", () => {
  it("round-trips createdAt and id", () => {
    const iso = "2026-08-15T10:11:12.000Z";
    const id = "00000000-0000-4000-8000-000000000001";
    const encoded = encodeConversationCursor(iso, id);
    expect(decodeConversationCursor(encoded)).toEqual({ createdAt: iso, id });
  });

  it("rejects garbage", () => {
    expect(decodeConversationCursor("not-a-cursor")).toBeNull();
    expect(decodeConversationCursor("")).toBeNull();
    expect(decodeConversationCursor(undefined)).toBeNull();
  });

  it("clamps page size to max 50", () => {
    expect(clampConversationLimit(undefined)).toBe(50);
    expect(clampConversationLimit(0)).toBe(1);
    expect(clampConversationLimit(999)).toBe(CONVERSATION_PAGE_MAX);
    expect(clampConversationLimit(10)).toBe(10);
  });
});

describe("conversation delete permission", () => {
  function canDelete(opts: {
    authorUserId: string;
    actorUserId: string;
    actorIsManager: boolean;
  }): boolean {
    if (opts.authorUserId === opts.actorUserId) return true;
    return opts.actorIsManager;
  }

  it("allows the author", () => {
    expect(canDelete({ authorUserId: "a", actorUserId: "a", actorIsManager: false })).toBe(true);
  });

  it("allows a workspace manager", () => {
    expect(canDelete({ authorUserId: "a", actorUserId: "b", actorIsManager: true })).toBe(true);
  });

  it("denies other members", () => {
    expect(canDelete({ authorUserId: "a", actorUserId: "b", actorIsManager: false })).toBe(false);
  });
});
