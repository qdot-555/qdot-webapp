import { describe, expect, it } from "vitest";
import {
  formatMsg91UserError,
  isMsg91IpBlocked,
} from "@/lib/auth/msg91-errors";

describe("msg91-errors", () => {
  it("detects IPBlocked widget payload", () => {
    expect(
      isMsg91IpBlocked({ message: "IPBlocked", type: "error", code: "408" })
    ).toBe(true);
  });

  it("returns actionable copy for IPBlocked", () => {
    const msg = formatMsg91UserError(
      { message: "IPBlocked", code: "408" },
      "Failed"
    );
    expect(msg).toContain("IP");
    expect(msg).toContain("MSG91");
  });
});
