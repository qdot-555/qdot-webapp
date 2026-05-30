import { describe, expect, it } from "vitest";
import { sanitizeRichHtml } from "@/lib/richtext/sanitize";

const UID = "11111111-1111-1111-1111-111111111111";

describe("sanitizeRichHtml", () => {
  it("keeps allowed formatting tags", () => {
    const html = "<p><strong>bold</strong> <em>it</em></p><ul><li>a</li></ul>";
    expect(sanitizeRichHtml(html)).toBe(html);
  });

  it("removes script tags and event handlers", () => {
    expect(sanitizeRichHtml('<p onclick="evil()">x</p>')).toBe("<p>x</p>");
    expect(sanitizeRichHtml('<script>alert(1)</script><p>ok</p>')).toBe("<p>ok</p>");
  });

  it("strips javascript: urls but keeps safe links", () => {
    expect(sanitizeRichHtml('<a href="javascript:alert(1)">x</a>')).not.toContain("javascript:");
    const safe = sanitizeRichHtml('<a href="https://example.com">x</a>');
    expect(safe).toContain('href="https://example.com"');
    expect(safe).toContain('rel="noopener noreferrer"');
  });

  it("keeps valid mention spans", () => {
    const html = `<p><span data-mention data-type="member" data-id="${UID}">@Jane</span></p>`;
    const out = sanitizeRichHtml(html);
    expect(out).toContain("data-mention");
    expect(out).toContain(`data-id="${UID}"`);
  });

  it("drops mention spans with invalid id (keeps text)", () => {
    const out = sanitizeRichHtml(
      '<span data-mention data-type="member" data-id="nope">@Jane</span>'
    );
    expect(out).not.toContain("data-mention");
    expect(out).toContain("@Jane");
  });

  it("removes disallowed style/class attributes", () => {
    const out = sanitizeRichHtml('<p style="color:red" class="x">hi</p>');
    expect(out).toBe("<p>hi</p>");
  });

  it("returns empty string for nullish input", () => {
    expect(sanitizeRichHtml(null)).toBe("");
    expect(sanitizeRichHtml(undefined)).toBe("");
  });
});
