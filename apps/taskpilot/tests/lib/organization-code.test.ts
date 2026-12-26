import { describe, expect, it } from "vitest";
import {
  ORG_CODE_LENGTH,
  formatOrganizationCode,
  generateOrganizationCode,
  isValidOrganizationCode,
  looksLikeOrganizationCode,
  luhnCheckDigit,
  normalizeOrganizationCode,
} from "@/lib/organization-code";
import { countryCodeFromName, countryName, countryOptions, isIsoCountryCode } from "@/lib/location/iso-countries";

describe("generateOrganizationCode", () => {
  it("is the country + 13 digits and passes its own check", () => {
    for (let i = 0; i < 500; i++) {
      const code = generateOrganizationCode("IN");
      expect(code).toMatch(/^IN[0-9]{13}$/);
      expect(code).toHaveLength(ORG_CODE_LENGTH);
      expect(isValidOrganizationCode(code)).toBe(true);
    }
  });

  it("uses the country it is given (any case)", () => {
    expect(generateOrganizationCode("us").slice(0, 2)).toBe("US");
    expect(generateOrganizationCode("GB").slice(0, 2)).toBe("GB");
  });

  it("rejects a country that is not two letters", () => {
    expect(() => generateOrganizationCode("IND")).toThrow();
    expect(() => generateOrganizationCode("1N")).toThrow();
  });

  it("does not repeat in practice and uses every digit", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateOrganizationCode("IN")));
    expect(codes.size).toBe(2000);
    const digits = new Set([...codes].flatMap((c) => c.slice(2, 14).split("")));
    expect(digits.size).toBe(10);
  });
});

describe("isValidOrganizationCode", () => {
  const code = generateOrganizationCode("IN");

  it("catches any single mistyped digit", () => {
    for (let pos = 2; pos < ORG_CODE_LENGTH; pos++) {
      for (let d = 0; d <= 9; d++) {
        if (String(d) === code[pos]) continue;
        const typo = code.slice(0, pos) + d + code.slice(pos + 1);
        expect(isValidOrganizationCode(typo)).toBe(false);
      }
    }
  });

  it("catches swapping two neighbouring different digits (except Luhn's 0↔9 blind spot)", () => {
    for (let pos = 2; pos < ORG_CODE_LENGTH - 1; pos++) {
      const a = code[pos];
      const b = code[pos + 1];
      if (a === b || (a + b === "09") || (a + b === "90")) continue;
      const swapped = code.slice(0, pos) + b + a + code.slice(pos + 2);
      expect(isValidOrganizationCode(swapped)).toBe(false);
    }
  });

  it("catches the wrong country on the same digits", () => {
    expect(isValidOrganizationCode("US" + code.slice(2))).toBe(false);
  });

  it("needs the exact format", () => {
    expect(isValidOrganizationCode(code.slice(0, 14))).toBe(false);
    expect(isValidOrganizationCode(code + "0")).toBe(false);
    expect(isValidOrganizationCode(code.toLowerCase())).toBe(false);
    expect(isValidOrganizationCode("ACME")).toBe(false);
  });

  it("matches a hand-computed example", () => {
    // I=18, N=23 → payload 1823 + 000000000000; Luhn over it gives 4.
    expect(luhnCheckDigit("1823000000000000")).toBe(4);
    expect(isValidOrganizationCode("IN0000000000004")).toBe(true);
    expect(isValidOrganizationCode("IN0000000000005")).toBe(false);
  });
});

describe("typing and showing codes", () => {
  it("normalizes spaces, hyphens and case", () => {
    expect(normalizeOrganizationCode(" in 4821-7730 9152 6 ")).toBe("IN4821773091526");
  });

  it("groups a code for display and leaves anything else alone", () => {
    expect(formatOrganizationCode("IN4821773091526")).toBe("IN 4821 7730 9152 6");
    expect(formatOrganizationCode("ACME")).toBe("ACME");
    expect(formatOrganizationCode(null)).toBe("");
  });

  it("tells a code from a name", () => {
    expect(looksLikeOrganizationCode("IN 4821")).toBe(true);
    expect(looksLikeOrganizationCode("in48")).toBe(true);
    expect(looksLikeOrganizationCode("AB1 Builders")).toBe(false);
    expect(looksLikeOrganizationCode("Acme")).toBe(false);
  });
});

describe("countries", () => {
  it("knows ISO codes and their names", () => {
    expect(isIsoCountryCode("IN")).toBe(true);
    expect(isIsoCountryCode("XX")).toBe(false);
    expect(countryName("IN")).toBe("India");
  });

  it("reads a profile's country name or a code", () => {
    expect(countryCodeFromName("India")).toBe("IN");
    expect(countryCodeFromName("united states")).toBe("US");
    expect(countryCodeFromName("United Kingdom")).toBe("GB");
    expect(countryCodeFromName("gb")).toBe("GB");
    expect(countryCodeFromName("Other")).toBeNull();
    expect(countryCodeFromName("")).toBeNull();
  });

  it("covers every country in the app's existing country list", () => {
    for (const name of ["India", "United States", "United Kingdom", "Canada", "Australia", "Singapore",
      "United Arab Emirates", "Germany", "France", "Japan"]) {
      expect(countryCodeFromName(name)).not.toBeNull();
    }
  });

  it("lists every country once, sorted by name", () => {
    const options = countryOptions();
    expect(options.length).toBe(249);
    expect(new Set(options.map((o) => o.code)).size).toBe(249);
    const names = options.map((o) => o.name);
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
  });
});
