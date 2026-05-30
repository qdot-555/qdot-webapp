import { describe, expect, it } from "vitest";
import { detectMentionTrigger } from "@/components/mentions/use-mention-trigger";

describe("detectMentionTrigger", () => {
  it("detects an @ at the start of text", () => {
    const t = detectMentionTrigger("@ja", 3);
    expect(t).toEqual({ atIndex: 0, query: "ja", caret: 3 });
  });

  it("detects an @ preceded by a space", () => {
    const value = "hello @ja";
    const t = detectMentionTrigger(value, value.length);
    expect(t).toMatchObject({ atIndex: 6, query: "ja" });
  });

  it("detects an @ preceded by a newline", () => {
    const value = "line one\n@bob";
    const t = detectMentionTrigger(value, value.length);
    expect(t).toMatchObject({ query: "bob" });
  });

  it("does NOT trigger inside an email (mid-word @)", () => {
    const value = "mail me at jane@acme";
    expect(detectMentionTrigger(value, value.length)).toBeNull();
  });

  it("does NOT trigger when whitespace follows the @ before the caret", () => {
    const value = "@jane doe";
    // caret after "doe" -> whitespace between @ and caret closes the trigger
    expect(detectMentionTrigger(value, value.length)).toBeNull();
  });

  it("returns empty query right after typing @", () => {
    const t = detectMentionTrigger("hi @", 4);
    expect(t).toMatchObject({ query: "" });
  });

  it("ignores a second @ inside the query", () => {
    const value = "@foo@bar";
    expect(detectMentionTrigger(value, value.length)).toBeNull();
  });

  it("respects the max query length", () => {
    const long = "@" + "x".repeat(60);
    expect(detectMentionTrigger(long, long.length, 50)).toBeNull();
  });

  it("returns null at caret 0", () => {
    expect(detectMentionTrigger("@", 0)).toBeNull();
  });
});
