import { describe, expect, it } from "vitest";
import {
  currentIndianFyKey,
  isValidFyKey,
  parseFyKey,
  toIndianFy,
} from "@/lib/fy/indian";

describe("toIndianFy", () => {
  it("maps 1 Apr IST to new FY", () => {
    // 2025-03-31 18:30 UTC = 2025-04-01 00:00 IST
    const fy = toIndianFy(new Date("2025-03-31T18:30:00.000Z"));
    expect(fy.key).toBe("2025-26");
    expect(fy.label).toBe("FY 2025-26");
    expect(fy.startYear).toBe(2025);
  });

  it("maps 31 Mar IST to previous FY", () => {
    // 2025-03-31 18:29 UTC = 2025-03-31 23:59 IST
    const fy = toIndianFy(new Date("2025-03-31T18:29:00.000Z"));
    expect(fy.key).toBe("2024-25");
  });

  it("maps mid-year correctly", () => {
    const fy = toIndianFy(new Date("2025-08-09T06:00:00.000Z"));
    expect(fy.key).toBe("2025-26");
  });

  it("maps January to FY that started previous Apr", () => {
    const fy = toIndianFy(new Date("2026-01-15T06:00:00.000Z"));
    expect(fy.key).toBe("2025-26");
  });
});

describe("fy key helpers", () => {
  it("validates keys", () => {
    expect(isValidFyKey("2025-26")).toBe(true);
    expect(isValidFyKey("2025-25")).toBe(false);
    expect(isValidFyKey("25-26")).toBe(false);
  });

  it("parses keys", () => {
    expect(parseFyKey("2025-26")?.label).toBe("FY 2025-26");
    expect(parseFyKey("nope")).toBeNull();
  });

  it("returns current key", () => {
    expect(isValidFyKey(currentIndianFyKey())).toBe(true);
  });
});
