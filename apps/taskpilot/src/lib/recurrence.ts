/**
 * Recurrence utilities for computing next occurrence dates.
 * Used by the cron job to generate recurring task instances.
 */

import {
  addDays,
  addWeeks,
  addMonths,
  addMinutes,
  startOfDay,
  startOfMinute,
  isBefore,
  isAfter,
  getDay,
  getDate,
  lastDayOfMonth,
  setDate,
} from "date-fns";

export type RecurrenceType = "daily" | "weekly" | "monthly" | "custom" | "minute";

export type RecurrenceConfig = {
  interval?: number;
  daysOfWeek?: number[]; // 0-6 (0=Sun)
  dayOfMonth?: number | "last";
  endDate?: string;
  customCron?: string;
};

/**
 * Compute the next occurrence date for a recurring task.
 * @param lastGenerated - Last time an instance was created (or template's dueDate for first run)
 * @param recurrenceType - Frequency type
 * @param config - Recurrence configuration
 * @param referenceDate - Optional reference (e.g. today) - next occurrence must be on or after this
 * @returns Next occurrence Date, or null if past endDate or invalid
 */
export function getNextOccurrence(
  lastGenerated: Date,
  recurrenceType: RecurrenceType,
  config: RecurrenceConfig | null | undefined,
  referenceDate: Date = new Date()
): Date | null {
  const cfg = config ?? {};
  const interval = Math.max(1, cfg.interval ?? 1);
  const endDate = cfg.endDate ? new Date(cfg.endDate) : null;

  // Minute uses minute granularity; others use day
  const ref =
    recurrenceType === "minute" ? startOfMinute(referenceDate) : startOfDay(referenceDate);
  let base =
    recurrenceType === "minute" ? startOfMinute(lastGenerated) : startOfDay(lastGenerated);

  // If lastGenerated is before ref, start from ref for computing next
  if (isBefore(base, ref)) {
    base = ref;
  }

  let next: Date;

  switch (recurrenceType) {
    case "minute": {
      next = addMinutes(base, interval);
      break;
    }
    case "daily": {
      next = addDays(base, interval);
      break;
    }
    case "weekly": {
      // Every N weeks on the same day, or on selected daysOfWeek
      const daysOfWeek = cfg.daysOfWeek?.length
        ? cfg.daysOfWeek
        : [getDay(base)];
      next = addWeeks(base, interval);
      // If next is before ref, keep adding weeks until we're on or after ref
      while (isBefore(next, ref)) {
        next = addWeeks(next, interval);
      }
      // If daysOfWeek specified and next's day isn't in list, advance to next matching day
      if (daysOfWeek.length > 0 && !daysOfWeek.includes(getDay(next))) {
        for (let i = 1; i <= 7; i++) {
          const candidate = addDays(next, i);
          if (daysOfWeek.includes(getDay(candidate))) {
            next = candidate;
            break;
          }
        }
      }
      break;
    }
    case "monthly": {
      const dayOfMonth = cfg.dayOfMonth ?? getDate(base);
      next = addMonths(base, interval);
      if (dayOfMonth === "last") {
        next = lastDayOfMonth(next);
      } else {
        const lastDay = getDate(lastDayOfMonth(next));
        const targetDay = Math.min(dayOfMonth, lastDay);
        next = setDate(next, targetDay);
      }
      if (isBefore(next, ref)) {
        next = addMonths(next, interval);
        if (dayOfMonth === "last") {
          next = lastDayOfMonth(next);
        } else {
          const lastDay = getDate(lastDayOfMonth(next));
          next = setDate(next, Math.min(dayOfMonth as number, lastDay));
        }
      }
      break;
    }
    case "custom": {
      // Simplified custom: treat as "every N days" from config.interval
      const customInterval = cfg.interval ?? 1;
      next = addDays(base, customInterval);
      break;
    }
    default:
      return null;
  }

  if (endDate && isAfter(next, endDate)) {
    return null;
  }
  return next;
}

/**
 * Check if a next occurrence is due (on or before reference date).
 * Used to decide whether to create an instance.
 * For "minute" type uses minute granularity; for others uses day.
 */
export function isOccurrenceDue(
  nextOccurrence: Date,
  referenceDate: Date = new Date(),
  recurrenceType?: RecurrenceType
): boolean {
  const useMinute = recurrenceType === "minute";
  const ref = useMinute ? startOfMinute(referenceDate) : startOfDay(referenceDate);
  const next = useMinute ? startOfMinute(nextOccurrence) : startOfDay(nextOccurrence);
  return !isAfter(next, ref);
}
