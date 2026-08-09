import { describe, expect, it } from "vitest";
import {
  authIdentifiersAgree,
  canonicalizeAuthIdentifier,
  normalizePhoneInput,
  phoneDigits,
  toCanonicalPhone,
  toCanonicalPhoneOrNull,
  phoneForDisplay,
  normalizePhoneForE164,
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

  describe("normalizePhoneForE164", () => {
    it("formats Indian numbers to E.164", () => {
      expect(normalizePhoneForE164("9876543210")).toBe("+919876543210");
      expect(normalizePhoneForE164("+91 98765 43210")).toBe("+919876543210");
      expect(normalizePhoneForE164("919876543210")).toBe("+919876543210");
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

  describe("canonicalizeAuthIdentifier", () => {
    it("lower-cases and trims emails", () => {
      expect(canonicalizeAuthIdentifier("  Alice@Example.COM ")).toEqual({
        kind: "email",
        value: "alice@example.com",
      });
    });

    it("reduces phones to the last 10 digits regardless of formatting", () => {
      expect(canonicalizeAuthIdentifier("+91 98765 43210")).toEqual({
        kind: "phone",
        value: "9876543210",
      });
      expect(canonicalizeAuthIdentifier("919876543210")).toEqual({
        kind: "phone",
        value: "9876543210",
      });
    });

    it("returns null for empty or insufficient input", () => {
      expect(canonicalizeAuthIdentifier("")).toBeNull();
      expect(canonicalizeAuthIdentifier("   ")).toBeNull();
      expect(canonicalizeAuthIdentifier(null)).toBeNull();
      expect(canonicalizeAuthIdentifier(undefined)).toBeNull();
      expect(canonicalizeAuthIdentifier("12345")).toBeNull();
    });
  });

  describe("authIdentifiersAgree", () => {
    it("treats matching emails as equal (case- and whitespace-insensitive)", () => {
      expect(
        authIdentifiersAgree("Alice@Example.com", "alice@example.com  ")
      ).toBe(true);
    });

    it("treats phones in different formats as equal when last 10 digits match", () => {
      expect(authIdentifiersAgree("+919876543210", "919876543210")).toBe(true);
      expect(authIdentifiersAgree("9876543210", "+91 98765 43210")).toBe(true);
    });

    it("returns false when emails differ", () => {
      expect(authIdentifiersAgree("a@example.com", "b@example.com")).toBe(false);
    });

    it("returns false when phones clearly differ", () => {
      expect(authIdentifiersAgree("+919876543210", "+919999999999")).toBe(false);
    });

    it("returns false when one side is an email and the other a phone", () => {
      expect(authIdentifiersAgree("alice@example.com", "+919876543210")).toBe(
        false
      );
    });

    it("returns true when either side cannot be canonicalised (avoids false-reject)", () => {
      expect(authIdentifiersAgree("", "+919876543210")).toBe(true);
      expect(authIdentifiersAgree("+919876543210", "")).toBe(true);
      expect(authIdentifiersAgree(null, "alice@example.com")).toBe(true);
    });
  });

  describe("phoneForDisplay", () => {
    it("formats canonical India numbers for text inputs", () => {
      expect(phoneForDisplay("919876543210")).toBe("+91 98765 43210");
    });

    it("returns empty string for null/empty", () => {
      expect(phoneForDisplay(null)).toBe("");
      expect(phoneForDisplay("")).toBe("");
    });
  });
});
