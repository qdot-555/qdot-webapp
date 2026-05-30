import { describe, expect, it } from "vitest";
import { suggestOrganizationCode } from "@/lib/organization-code";

describe("suggestOrganizationCode", () => {
  it("derives code from the first word when suffix is stripped", () => {
    expect(suggestOrganizationCode("Acme Inc.")).toBe("ACME");
  });

  it("uses the first word for multi-word names when it fits", () => {
    expect(suggestOrganizationCode("Blue Sky Analytics")).toBe("BLUE");
  });

  it("builds an acronym when the first word is too long", () => {
    expect(suggestOrganizationCode("International Business Machines")).toBe("IBM");
  });

  it("returns empty string for blank input", () => {
    expect(suggestOrganizationCode("   ")).toBe("");
  });
});
