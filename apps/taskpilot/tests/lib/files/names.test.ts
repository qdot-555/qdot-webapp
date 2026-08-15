import { describe, expect, it } from "vitest";
import {
  customerDriveFolderName,
  customerFyScopeKey,
  pickCanonicalCustomerId,
  sanitizeCustomerFolderBaseName,
} from "@/lib/files/names";

describe("file explorer names", () => {
  it("sanitizes folder base names", () => {
    expect(sanitizeCustomerFolderBaseName("  Acme / Co\\  ")).toBe("Acme - Co-");
    expect(sanitizeCustomerFolderBaseName("   ")).toBe("Customer");
  });

  it("includes id8 for uniqueness", () => {
    const name = customerDriveFolderName("Acme", "abcdef12-3456-7890-abcd-ef1234567890");
    expect(name).toBe("Acme (abcdef12)");
  });

  it("builds fy scope key", () => {
    expect(customerFyScopeKey("c1", "2025-26")).toBe("c1:2025-26");
  });

  it("picks canonical as min uuid", () => {
    expect(
      pickCanonicalCustomerId([
        "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      ])
    ).toBe("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    expect(pickCanonicalCustomerId([])).toBeNull();
  });
});
