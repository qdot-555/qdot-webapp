/**
 * Indian financial year helpers (1 Apr → 31 Mar, Asia/Kolkata).
 */

export const INDIAN_FY_TIMEZONE = "Asia/Kolkata";

export type IndianFy = {
  key: string; // "2025-26"
  label: string; // "FY 2025-26"
  startYear: number; // calendar year of 1 Apr
};

const FY_KEY_RE = /^(\d{4})-(\d{2})$/;

function partsInIst(date: Date): { year: number; month: number; day: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: INDIAN_FY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  if (!year || !month || !day) {
    throw new Error("Failed to resolve IST calendar parts");
  }
  return { year, month, day };
}

export function toIndianFy(date: Date = new Date()): IndianFy {
  const { year, month } = partsInIst(date);
  // Apr (4) … Dec → FY starts this calendar year; Jan–Mar → previous
  const startYear = month >= 4 ? year : year - 1;
  const endYY = String((startYear + 1) % 100).padStart(2, "0");
  const key = `${startYear}-${endYY}`;
  return { key, label: `FY ${key}`, startYear };
}

export function indianFyLabel(key: string): string {
  return `FY ${key}`;
}

export function isValidFyKey(key: string): boolean {
  const m = FY_KEY_RE.exec(key);
  if (!m) return false;
  const start = Number(m[1]);
  const endYY = Number(m[2]);
  return endYY === (start + 1) % 100;
}

export function currentIndianFyKey(): string {
  return toIndianFy(new Date()).key;
}

export function parseFyKey(key: string): IndianFy | null {
  if (!isValidFyKey(key)) return null;
  const startYear = Number(key.slice(0, 4));
  return { key, label: indianFyLabel(key), startYear };
}
