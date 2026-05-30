import { describe, expect, it } from "vitest";
import {
  isLikelyHtml,
  legacyToHtml,
  richTextToPlain,
  mentionSpanHtml,
} from "@/lib/richtext/serialize";
import { parseMentionsFromHtml } from "@/lib/mentions/html";

const UID = "11111111-1111-1111-1111-111111111111";
const UID2 = "22222222-2222-2222-2222-222222222222";

describe("isLikelyHtml", () => {
  it("detects html", () => {
    expect(isLikelyHtml("<p>hi</p>")).toBe(true);
    expect(isLikelyHtml('<span data-mention>x</span>')).toBe(true);
  });
  it("treats plain text and tokens as non-html", () => {
    expect(isLikelyHtml("just text")).toBe(false);
    expect(isLikelyHtml(`hi @[Jane](member:${UID})`)).toBe(false);
    expect(isLikelyHtml("")).toBe(false);
    expect(isLikelyHtml(null)).toBe(false);
  });
});

describe("richTextToPlain", () => {
  it("strips tags and converts mention spans to @Label", () => {
    const html = `<p>Hi <span data-mention data-type="member" data-id="${UID}">@Jane</span>!</p>`;
    expect(richTextToPlain(html)).toBe("Hi @Jane!");
  });
  it("turns block tags into newlines", () => {
    expect(richTextToPlain("<p>one</p><p>two</p>")).toBe("one\ntwo");
    expect(richTextToPlain("<ul><li>a</li><li>b</li></ul>")).toBe("a\nb");
  });
  it("handles legacy tokens", () => {
    expect(richTextToPlain(`hi @[Jane](member:${UID})`)).toBe("hi @Jane");
  });
  it("decodes entities", () => {
    expect(richTextToPlain("<p>a &amp; b &lt;c&gt;</p>")).toBe("a & b <c>");
  });
});

describe("legacyToHtml", () => {
  it("wraps lines in paragraphs and converts tokens to spans", () => {
    const html = legacyToHtml(`Hello @[Jane](member:${UID})`);
    expect(html).toContain("<p>");
    expect(html).toContain(`data-id="${UID}"`);
    expect(html).toContain("@Jane");
  });
  it("splits double newlines into separate paragraphs", () => {
    const html = legacyToHtml("para one\n\npara two");
    expect(html).toBe("<p>para one</p><p>para two</p>");
  });
  it("escapes html-special characters", () => {
    expect(legacyToHtml("a < b & c")).toBe("<p>a &lt; b &amp; c</p>");
  });
  it("passes through content already html", () => {
    expect(legacyToHtml("<p>x</p>")).toBe("<p>x</p>");
  });
  it("round-trips token -> html -> plain", () => {
    const html = legacyToHtml(`Hi @[Jane](member:${UID}) and @[Acme](customer:${UID2})`);
    expect(richTextToPlain(html)).toBe("Hi @Jane and @Acme");
  });
});

describe("parseMentionsFromHtml", () => {
  it("extracts and dedupes mentions", () => {
    const html =
      `<p><span data-mention data-type="member" data-id="${UID}">@Jane</span> ` +
      `<span data-mention data-type="member" data-id="${UID}">@Jane</span> ` +
      `<span data-mention data-type="customer" data-id="${UID2}">@Acme</span></p>`;
    expect(parseMentionsFromHtml(html)).toEqual([
      { type: "member", id: UID, label: "Jane" },
      { type: "customer", id: UID2, label: "Acme" },
    ]);
  });
  it("ignores spans with invalid type or id", () => {
    expect(
      parseMentionsFromHtml('<span data-mention data-type="member" data-id="bad">@x</span>')
    ).toEqual([]);
    expect(
      parseMentionsFromHtml(`<span data-mention data-type="other" data-id="${UID}">@x</span>`)
    ).toEqual([]);
  });
  it("returns empty for non-mention html", () => {
    expect(parseMentionsFromHtml("<p>nothing here</p>")).toEqual([]);
  });

  it("matches mentionSpanHtml output", () => {
    const span = mentionSpanHtml("member", UID, "Jane Doe");
    expect(parseMentionsFromHtml(span)).toEqual([
      { type: "member", id: UID, label: "Jane Doe" },
    ]);
  });
});
