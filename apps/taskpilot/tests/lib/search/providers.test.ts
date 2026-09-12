import { describe, expect, it } from "vitest";
import { detectMatchedField } from "@/lib/search/matched-field";
import {
  buildIlikePattern,
  escapeIlike,
  normalizeIdentifier,
  normalizePhone,
} from "@/lib/search/normalize";
import { customerSearchFields, profileSearchFields } from "@/lib/search/search-fields";
import { getSearchProviders } from "@/lib/search/server/orchestrator";

describe("search normalize", () => {
  it("escapes ILIKE wildcards", () => {
    expect(escapeIlike("100%")).toBe("100\\%");
    expect(escapeIlike("a_b")).toBe("a\\_b");
    expect(buildIlikePattern("100%")).toBe("%100\\%%");
  });

  it("normalizes phone numbers to digits only", () => {
    expect(normalizePhone("+91 98765-43210")).toBe("919876543210");
  });

  it("normalizes identifiers to uppercase alphanumeric", () => {
    expect(normalizeIdentifier("27aab-cu9603r1zm")).toBe("27AABCU9603R1ZM");
  });
});

describe("search-fields", () => {
  it("builds customer normalized columns on write", () => {
    expect(
      customerSearchFields({
        phoneNumber: "+91 98765 43210",
        companyPhone: "(022) 1234-5678",
        gstin: "27aab-cu9603r1zm",
      })
    ).toEqual({
      phoneDigits: "919876543210",
      companyPhoneDigits: "02212345678",
      gstinNormalized: "27AABCU9603R1ZM",
    });
  });

  it("builds profile normalized columns on write", () => {
    expect(
      profileSearchFields({
        phoneNumber: "+91 9876543210",
        pan: "abcde1234f",
      })
    ).toEqual({
      phoneDigits: "919876543210",
      panNormalized: "ABCDE1234F",
    });
  });

  it("only includes fields that were provided", () => {
    expect(customerSearchFields({ phoneNumber: "9876543210" })).toEqual({
      phoneDigits: "9876543210",
    });
  });
});

describe("detectMatchedField", () => {
  it("detects email matches", () => {
    expect(
      detectMatchedField("acme.com", [
        { label: "Email", value: "billing@acme.com" },
        { label: "Name", value: "Acme" },
      ])
    ).toBe("Email");
  });

  it("detects normalized phone matches", () => {
    expect(
      detectMatchedField("9876543210", [
        { label: "Phone", value: "+91 98765 43210", normalize: "phone" },
        { label: "Name", value: "Raj" },
      ])
    ).toBe("Phone");
  });

  it("detects normalized GSTIN matches", () => {
    expect(
      detectMatchedField("cu9603", [
        { label: "GSTIN", value: "27AABCU9603R1ZM", normalize: "identifier" },
        { label: "Name", value: "Acme" },
      ])
    ).toBe("GSTIN");
  });
});

describe("getSearchProviders", () => {
  it("returns requested providers only", () => {
    const providers = getSearchProviders(["customer", "task", "board"]);
    expect(providers).toHaveLength(3);
    expect(providers.map((p) => p.meta.type)).toEqual(["customer", "task", "board"]);
  });

  it("ignores unknown types", () => {
    const providers = getSearchProviders(["customer", "invalid_type" as any]);
    expect(providers).toHaveLength(1);
    expect(providers[0].meta.type).toBe("customer");
  });
});
