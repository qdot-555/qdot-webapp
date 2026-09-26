import { describe, expect, it } from "vitest";
import { safePhotoUrl } from "@/components/chat/chat-ui";

describe("safePhotoUrl", () => {
  it("accepts https avatars", () => {
    expect(safePhotoUrl("https://cdn.example/a.png")).toBe("https://cdn.example/a.png");
  });

  it("accepts same-origin relative paths", () => {
    expect(safePhotoUrl("/uploads/me.jpg")).toBe("/uploads/me.jpg");
  });

  it("rejects protocol-relative and javascript URLs", () => {
    expect(safePhotoUrl("//evil.example/x")).toBeNull();
    expect(safePhotoUrl("javascript:alert(1)")).toBeNull();
    expect(safePhotoUrl("")).toBeNull();
  });
});
