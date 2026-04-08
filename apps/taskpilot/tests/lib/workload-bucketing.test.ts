import { describe, expect, it } from "vitest";
import { getUtcWorkloadBounds } from "@/lib/workload/bucketing";

describe("getUtcWorkloadBounds", () => {
  it("uses UTC midnight for the calendar day", () => {
    const now = new Date("2026-04-04T15:30:00.000Z");
    const { startOfTodayUtc, windowEndUtc } = getUtcWorkloadBounds(now);
    expect(startOfTodayUtc.toISOString()).toBe("2026-04-04T00:00:00.000Z");
    expect(windowEndUtc.toISOString()).toBe("2026-04-11T00:00:00.000Z");
  });
});
