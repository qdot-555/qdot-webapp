import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getOverdueCalendarDays, formatDueDateOnCard } from "@/lib/due-date-display";

/** Fixed "today": April 4, 2026 local noon */
describe("due-date-display", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 4, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns null when no due date", () => {
    expect(getOverdueCalendarDays(null)).toBeNull();
    expect(getOverdueCalendarDays(undefined)).toBeNull();
    expect(formatDueDateOnCard(null)).toBeNull();
  });

  it("returns null when due today (not overdue)", () => {
    const iso = new Date(2026, 3, 4, 9, 0, 0).toISOString();
    expect(getOverdueCalendarDays(iso)).toBeNull();
    expect(formatDueDateOnCard(iso)?.overdueDays).toBeNull();
  });

  it("returns null when due tomorrow", () => {
    const iso = new Date(2026, 3, 5, 8, 0, 0).toISOString();
    expect(getOverdueCalendarDays(iso)).toBeNull();
  });

  it("returns 1 day overdue for yesterday", () => {
    const iso = new Date(2026, 3, 3, 15, 0, 0).toISOString();
    expect(getOverdueCalendarDays(iso)).toBe(1);
    const card = formatDueDateOnCard(iso);
    expect(card?.overdueDays).toBe(1);
    expect(card?.dateShort).toBeTruthy();
    expect(card?.ariaLabel).toMatch(/1 day overdue/);
  });

  it("returns N days for older dues", () => {
    const iso = new Date(2026, 3, 1, 12, 0, 0).toISOString();
    expect(getOverdueCalendarDays(iso)).toBe(3);
    const card = formatDueDateOnCard(iso);
    expect(card?.dateShort).toBeTruthy();
    expect(card?.ariaLabel).toMatch(/3 days overdue/);
  });
});
