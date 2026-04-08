/**
 * UTC day boundaries for workload due-date buckets.
 * v1 uses UTC only; PRD documents this in API meta.
 */

export type UtcDayBounds = {
  /** UTC midnight at the start of the calendar day containing `now`. */
  startOfTodayUtc: Date;
  /** startOfTodayUtc + 7 days (rolling window for “due soon”). */
  windowEndUtc: Date;
};

/** Returns start of UTC day for the given instant and the 7-day window end. */
export function getUtcWorkloadBounds(now: Date): UtcDayBounds {
  const startOfTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const windowEndUtc = new Date(startOfTodayUtc.getTime() + 7 * 24 * 60 * 60 * 1000);
  return { startOfTodayUtc, windowEndUtc };
}
