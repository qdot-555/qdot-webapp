/** Max length enforced by organization code schema */
export const ORGANIZATION_CODE_MAX_LENGTH = 10;

const BUSINESS_SUFFIXES =
  /\b(inc|llc|ltd|corp|corporation|co|company|pvt|private|limited|lp|llp)\b\.?/gi;

/**
 * Suggest a short organization code from a display name (e.g. "Acme Inc." → "ACME").
 * Output is uppercase alphanumeric with optional hyphens, max 10 characters.
 */
export function suggestOrganizationCode(name: string): string {
  const withoutSuffix = name.trim().replace(BUSINESS_SUFFIXES, "").trim();
  const words = withoutSuffix
    .split(/\s+/)
    .map((word) => word.replace(/[^A-Za-z0-9-]/g, ""))
    .filter(Boolean);

  if (words.length === 0) return "";

  if (words.length === 1) {
    return words[0].toUpperCase().slice(0, ORGANIZATION_CODE_MAX_LENGTH);
  }

  const firstWord = words[0].toUpperCase();
  if (firstWord.length <= ORGANIZATION_CODE_MAX_LENGTH) {
    return firstWord.slice(0, ORGANIZATION_CODE_MAX_LENGTH);
  }

  return words
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase()
    .slice(0, ORGANIZATION_CODE_MAX_LENGTH);
}
