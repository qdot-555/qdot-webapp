/**
 * Recurrence utilities for computing occurrence dates of recurring tasks.
 * Used by the recurring-tasks cron job to generate task instances.
 *
 * All calendar math is UTC: due dates from the task form are stored as UTC midnight and the
 * cron runs at 00:00 UTC, so results must not depend on the server's local timezone.
 */

export const RECURRENCE_TYPES = ["daily", "weekly", "monthly", "custom", "minute"] as const;

export type RecurrenceType = (typeof RECURRENCE_TYPES)[number];

export type RecurrenceConfig = {
  interval?: number;
  daysOfWeek?: number[]; // 0-6 (0=Sun)
  dayOfMonth?: number | "last";
  endDate?: string;
  customCron?: string;
};

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** Safety cap when walking forward through weekly/monthly occurrences. */
const MAX_OCCURRENCE_STEPS = 5_000;

export function isRecurrenceType(value: unknown): value is RecurrenceType {
  return typeof value === "string" && (RECURRENCE_TYPES as readonly string[]).includes(value);
}

function utcDayStart(ms: number): number {
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

function minuteStart(ms: number): number {
  return Math.floor(ms / MINUTE_MS) * MINUTE_MS;
}

function intervalOf(cfg: RecurrenceConfig): number {
  const n = Math.floor(Number(cfg.interval ?? 1));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** Start (UTC) of the inclusive end day, or null when unset/invalid. */
function endDayOf(cfg: RecurrenceConfig): number | null {
  if (!cfg.endDate) return null;
  const ms = Date.parse(cfg.endDate);
  return Number.isNaN(ms) ? null : utcDayStart(ms);
}

function daysOfWeekOf(cfg: RecurrenceConfig): number[] | null {
  const days = [...new Set((cfg.daysOfWeek ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
  return days.length > 0 ? days.sort((a, b) => a - b) : null;
}

function dayOfMonthOf(cfg: RecurrenceConfig): number | "last" | null {
  const d = cfg.dayOfMonth;
  if (d === "last") return d;
  return typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 31 ? d : null;
}

function monthlyCandidate(year: number, month: number, dayOfMonth: number | "last"): number {
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = dayOfMonth === "last" ? daysInMonth : Math.min(dayOfMonth, daysInMonth);
  return Date.UTC(year, month, day);
}

/**
 * Compute the first occurrence strictly after `after` (a later minute for "minute", a later
 * day otherwise). The time of day of `after` is kept for day-based types.
 * @param after - The last generated occurrence (or the template's due date before the first run)
 * @param recurrenceType - Frequency type
 * @param config - Recurrence configuration
 * @param anchor - The series start (template due date); supplies defaults for weekday/day of month
 * @returns Next occurrence, or null if it falls after `endDate` or the input is invalid
 */
export function getNextOccurrence(
  after: Date,
  recurrenceType: RecurrenceType,
  config: RecurrenceConfig | null | undefined,
  anchor: Date = after
): Date | null {
  const cfg = config ?? {};
  const interval = intervalOf(cfg);
  const afterMs = after.getTime();
  if (Number.isNaN(afterMs)) return null;
  const anchorDate = Number.isNaN(anchor.getTime()) ? after : anchor;

  const afterDay = utcDayStart(afterMs);
  const timeOfDay = afterMs - afterDay;
  let next: number;

  switch (recurrenceType) {
    case "minute": {
      next = minuteStart(afterMs) + interval * MINUTE_MS;
      break;
    }
    case "daily":
    case "custom": {
      // "custom" is "every N days" until customCron is supported.
      next = afterMs + interval * DAY_MS;
      break;
    }
    case "weekly": {
      // Every N weeks (counted from the week of `after`) on the selected weekdays.
      const days = daysOfWeekOf(cfg) ?? [anchorDate.getUTCDay()];
      const weekStart = afterDay - new Date(afterDay).getUTCDay() * DAY_MS;
      let found: number | null = null;
      for (const week of [0, interval]) {
        for (const d of days) {
          const candidate = weekStart + (week * 7 + d) * DAY_MS;
          if (candidate > afterDay) {
            found = candidate;
            break;
          }
        }
        if (found !== null) break;
      }
      if (found === null) return null;
      next = found + timeOfDay;
      break;
    }
    case "monthly": {
      // Every N months on dayOfMonth (clamped to short months), or the anchor's day.
      const dom = dayOfMonthOf(cfg) ?? anchorDate.getUTCDate();
      const d = new Date(afterDay);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth();
      const sameMonth = monthlyCandidate(year, month, dom);
      next = (sameMonth > afterDay ? sameMonth : monthlyCandidate(year, month + interval, dom)) + timeOfDay;
      break;
    }
    default:
      return null;
  }

  const endDay = endDayOf(cfg);
  if (endDay !== null && utcDayStart(next) > endDay) {
    return null;
  }
  return new Date(next);
}

/**
 * Check if an occurrence is due (on or before the reference date).
 * For "minute" type uses minute granularity; for others uses the UTC day.
 */
export function isOccurrenceDue(
  nextOccurrence: Date,
  referenceDate: Date = new Date(),
  recurrenceType?: RecurrenceType
): boolean {
  if (recurrenceType === "minute") {
    return minuteStart(nextOccurrence.getTime()) <= minuteStart(referenceDate.getTime());
  }
  return utcDayStart(nextOccurrence.getTime()) <= utcDayStart(referenceDate.getTime());
}

/**
 * The latest occurrence after `after` that is due by `now`, or null if none is due yet.
 * Missed occurrences (e.g. the cron did not run for a few days) collapse into this single
 * most recent one so a board is never flooded with stale copies.
 */
export function getDueOccurrence(
  after: Date,
  recurrenceType: RecurrenceType,
  config: RecurrenceConfig | null | undefined,
  now: Date = new Date(),
  anchor: Date = after
): Date | null {
  const cfg = config ?? {};
  if (Number.isNaN(after.getTime())) return null;

  // Never look past the last moment of the series' end day.
  const endDay = endDayOf(cfg);
  const limitMs = endDay !== null ? Math.min(now.getTime(), endDay + DAY_MS - 1) : now.getTime();
  const limit = new Date(limitMs);

  let cursor = after;
  const interval = intervalOf(cfg);
  const stepMs =
    recurrenceType === "minute"
      ? interval * MINUTE_MS
      : recurrenceType === "daily" || recurrenceType === "custom"
        ? interval * DAY_MS
        : null;
  if (stepMs !== null) {
    // Fixed-interval series: jump to one step before the last due occurrence.
    const base = recurrenceType === "minute" ? minuteStart(after.getTime()) : utcDayStart(after.getTime());
    const top = recurrenceType === "minute" ? minuteStart(limitMs) : utcDayStart(limitMs);
    const steps = Math.floor((top - base) / stepMs);
    if (steps >= 2) cursor = new Date(after.getTime() + (steps - 1) * stepMs);
  }

  let due: Date | null = null;
  for (let i = 0; i < MAX_OCCURRENCE_STEPS; i++) {
    const next = getNextOccurrence(cursor, recurrenceType, cfg, anchor);
    if (!next || !isOccurrenceDue(next, limit, recurrenceType)) break;
    due = next;
    cursor = next;
  }
  return due;
}
