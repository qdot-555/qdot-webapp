import { describe, expect, it } from "vitest";
import {
  normalizePhoneInput,
  phoneDigits,
  toCanonicalPhone,
  toCanonicalPhoneOrNull,
} from "@/lib/auth/profile-lookup";

describe("auth/profile-lookup", () => {
  describe("phoneDigits", () => {
    it("returns only the decimal digits", () => {
      expect(phoneDigits(" +91 (987) 654-3210 ")).toBe("919876543210");
    });

    it("returns an empty string for null/undefined", () => {
      expect(phoneDigits(null)).toBe("");
      expect(phoneDigits(undefined)).toBe("");
      expect(phoneDigits("")).toBe("");
    });
  });

  describe("normalizePhoneInput", () => {
    it("strips spaces, dashes, and parentheses while keeping the +", () => {
      expect(normalizePhoneInput(" +91 (987) 654-3210 ")).toBe("+919876543210");
    });

    it("returns the input untouched when already normalized", () => {
      expect(normalizePhoneInput("+919876543210")).toBe("+919876543210");
    });
  });

  describe("toCanonicalPhone", () => {
    it("prepends the default country code to bare 10-digit numbers", () => {
      expect(toCanonicalPhone("9876543210")).toBe("919876543210");
    });

    it("strips formatting from already country-coded numbers", () => {
      expect(toCanonicalPhone("+91 98765 43210")).toBe("919876543210");
      expect(toCanonicalPhone("+91-98765-43210")).toBe("919876543210");
      expect(toCanonicalPhone("+919876543210")).toBe("919876543210");
    });

    it("preserves non-default country codes", () => {
      expect(toCanonicalPhone("+1 (415) 555-1234")).toBe("14155551234");
    });

    it("respects an explicit default country code", () => {
      expect(toCanonicalPhone("4155551234", "1")).toBe("14155551234");
    });

    it("returns an empty string for empty input", () => {
      expect(toCanonicalPhone("")).toBe("");
      expect(toCanonicalPhone("   ")).toBe("");
    });
  });

  describe("toCanonicalPhoneOrNull", () => {
    it("returns null for null/undefined/empty input", () => {
      expect(toCanonicalPhoneOrNull(null)).toBe(null);
      expect(toCanonicalPhoneOrNull(undefined)).toBe(null);
      expect(toCanonicalPhoneOrNull("")).toBe(null);
      expect(toCanonicalPhoneOrNull("   ")).toBe(null);
    });

    it("returns the canonical form when input has digits", () => {
      expect(toCanonicalPhoneOrNull("+91 98765 43210")).toBe("919876543210");
      expect(toCanonicalPhoneOrNull("9876543210")).toBe("919876543210");
    });

    it("collapses every common signup format to the same canonical value", () => {
      const variants = [
        "9876543210",
        "+91 9876543210",
        "+91 98765 43210",
        "+91-98765-43210",
        "+919876543210",
        "919876543210",
        "(987) 654-3210",
      ];
      const canonicalSet = new Set(
        variants.map((v) => toCanonicalPhoneOrNull(v))
      );
      expect(canonicalSet.size).toBe(1);
      expect(canonicalSet.has("919876543210")).toBe(true);
    });
  });
});
