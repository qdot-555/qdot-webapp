/** Escape ILIKE wildcard characters in user input. */
export function escapeIlike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/** Strip non-alphanumeric characters for identifier-style matching (phone, GSTIN, PAN). */
export function normalizeIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/** Digits only — for phone number matching. */
export function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

export function buildIlikePattern(query: string): string {
  return `%${escapeIlike(query.trim())}%`;
}
