import { describe, expect, it } from "vitest";
import { formatDisplayName } from "@/lib/format-display-name";

describe("formatDisplayName", () => {
  it("title-cases ALL CAPS OAuth names", () => {
    expect(formatDisplayName("MANOJ KUMAR")).toBe("Manoj Kumar");
  });

  it("preserves mixed-case names", () => {
    expect(formatDisplayName("Manoj Kumar")).toBe("Manoj Kumar");
  });

  it("handles hyphenated names", () => {
    expect(formatDisplayName("MARY-JANE WATSON")).toBe("Mary-Jane Watson");
  });

  it("returns empty string unchanged", () => {
    expect(formatDisplayName("")).toBe("");
    expect(formatDisplayName("   ")).toBe("");
  });
});
