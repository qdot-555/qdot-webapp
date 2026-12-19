/** The date ranges a report can be downloaded for, as Swipe offers them. */

export interface DateRange {
  key: string;
  label: string;
  from: string;
  to: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));

/** The financial year a date falls in, by the year it starts: "2026-11-28" → 2026. */
function fyStart(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

/**
 * This week (from Monday), this month, last month, this quarter, and the
 * financial year: `fy` ("2026-27") when the list is narrowed to one, else the
 * current one. `today` is "YYYY-MM-DD" in India.
 */
export function reportRanges(today: string, fy?: string | null): DateRange[] {
  const [y, m, d] = today.split("-").map(Number);
  const now = utc(y, m - 1, d);
  const monday = utc(y, m - 1, d - ((now.getUTCDay() + 6) % 7));
  const qStartMonth = Math.floor((m - 1) / 3) * 3;
  const fyYear = fy && /^\d{4}-\d{2}$/.test(fy) ? Number(fy.slice(0, 4)) : fyStart(today);
  const fyLabel = `${fyYear}-${String((fyYear + 1) % 100).padStart(2, "0")}`;
  return [
    { key: "week", label: "This week", from: iso(monday), to: today },
    { key: "month", label: "This month", from: iso(utc(y, m - 1, 1)), to: today },
    { key: "last-month", label: "Last month", from: iso(utc(y, m - 2, 1)), to: iso(utc(y, m - 1, 0)) },
    { key: "quarter", label: "This quarter", from: iso(utc(y, qStartMonth, 1)), to: today },
    { key: "fy", label: `FY ${fyLabel}`, from: `${fyYear}-04-01`, to: `${fyYear + 1}-03-31` },
  ];
}
