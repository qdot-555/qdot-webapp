import { afterEach, describe, expect, it } from "vitest";
import { getDueOccurrence, getNextOccurrence } from "@/lib/recurrence";

const d = (iso: string) => new Date(iso);
const iso = (date: Date | null) => date?.toISOString() ?? null;

describe("getDueOccurrence", () => {
  it("creates today's daily occurrence once yesterday's has been generated", () => {
    const now = d("2026-11-28T00:00:05Z");
    expect(iso(getDueOccurrence(d("2026-11-27T00:00:00Z"), "daily", { interval: 1 }, now))).toBe(
      "2026-11-28T00:00:00.000Z"
    );
    expect(getDueOccurrence(d("2026-11-28T00:00:00Z"), "daily", { interval: 1 }, now)).toBeNull();
  });

  it("collapses missed occurrences into the most recent due one", () => {
    const now = d("2026-11-28T09:00:00Z");
    expect(iso(getDueOccurrence(d("2026-11-18T00:00:00Z"), "daily", { interval: 3 }, now))).toBe(
      "2026-11-27T00:00:00.000Z"
    );
    expect(iso(getDueOccurrence(d("2026-11-28T08:55:00Z"), "minute", { interval: 1 }, now))).toBe(
      "2026-11-28T09:00:00.000Z"
    );
  });

  it("stops at an inclusive end date", () => {
    const cfg = { interval: 1, endDate: "2026-11-25" };
    expect(iso(getDueOccurrence(d("2026-11-20T00:00:00Z"), "daily", cfg, d("2026-11-28T00:00:00Z")))).toBe(
      "2026-11-25T00:00:00.000Z"
    );
    expect(getDueOccurrence(d("2026-11-25T00:00:00Z"), "daily", cfg, d("2026-11-28T00:00:00Z"))).toBeNull();
  });

  describe("outside UTC", () => {
    const tz = process.env.TZ;
    afterEach(() => {
      process.env.TZ = tz;
    });

    it("keeps UTC-midnight due dates on their calendar day", () => {
      process.env.TZ = "Asia/Kolkata";
      expect(
        iso(getDueOccurrence(d("2026-11-27T00:00:00Z"), "daily", { interval: 1 }, d("2026-11-28T00:00:05Z")))
      ).toBe("2026-11-28T00:00:00.000Z");
    });
  });
});

describe("getNextOccurrence", () => {
  it("walks selected weekdays and skips the off weeks of an N-week interval", () => {
    const cfg = { interval: 2, daysOfWeek: [1, 3] }; // Mon, Wed
    const mon = d("2026-11-23T00:00:00Z");
    const wed = getNextOccurrence(mon, "weekly", cfg);
    expect(iso(wed)).toBe("2026-11-25T00:00:00.000Z");
    expect(iso(getNextOccurrence(wed!, "weekly", cfg))).toBe("2026-12-07T00:00:00.000Z");
  });

  it("clamps the day of month for short months without drifting", () => {
    const cfg = { interval: 1, dayOfMonth: 31 };
    const feb = getNextOccurrence(d("2027-01-31T00:00:00Z"), "monthly", cfg);
    expect(iso(feb)).toBe("2027-02-28T00:00:00.000Z");
    expect(iso(getNextOccurrence(feb!, "monthly", cfg))).toBe("2027-03-31T00:00:00.000Z");
    expect(iso(getNextOccurrence(d("2028-01-15T00:00:00Z"), "monthly", { dayOfMonth: "last" }))).toBe(
      "2028-01-31T00:00:00.000Z"
    );
  });
});
