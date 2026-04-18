const DURATION_TOKEN_REGEX =
  /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/gi;

export function parseDurationInputToMinutes(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let totalMinutes = 0;
  let lastIndex = 0;
  let matched = false;

  for (const match of trimmed.matchAll(DURATION_TOKEN_REGEX)) {
    matched = true;
    const [token, amountRaw, unitRaw] = match;
    if (!token || !amountRaw || !unitRaw || match.index == null) return null;

    const gap = trimmed.slice(lastIndex, match.index).trim();
    if (gap.length > 0) return null;

    const amount = Number(amountRaw);
    if (!Number.isFinite(amount) || amount < 0) return null;

    const unit = unitRaw.toLowerCase();
    totalMinutes += unit.startsWith("h") ? Math.round(amount * 60) : Math.round(amount);
    lastIndex = match.index + token.length;
  }

  if (!matched) return null;
  if (trimmed.slice(lastIndex).trim().length > 0) return null;
  return totalMinutes > 0 ? totalMinutes : null;
}

export function formatDurationShort(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "0m";

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatDurationCompact(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "0h";
  const hours = minutes / 60;
  const rounded = Math.round(hours * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}h`;
}

export function minutesToDurationInput(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "";
  return formatDurationShort(minutes);
}

export function minutesToDecimalHours(minutes: number | null | undefined): number {
  if (!minutes || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 10) / 10;
}
