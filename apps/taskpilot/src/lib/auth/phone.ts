/**
 * Client-safe phone normalization helpers.
 *
 * Keep this module free of Node/DB imports so client components (e.g. login)
 * can use it without pulling `postgres` into the browser bundle.
 */

/**
 * Default country dialling code prepended to bare 10-digit numbers.
 * Matches the assumption used elsewhere in the app (login normaliser, signup
 * placeholders, MSG91 widget identifier, etc.).
 */
export const DEFAULT_COUNTRY_CODE = "91";

/** The local-subscriber suffix length used for format-agnostic matching. */
export const LOCAL_SUBSCRIBER_LENGTH = 10;

/** Returns just the decimal digits from any phone-shaped string. */
export function phoneDigits(input: string | null | undefined): string {
  if (!input) return "";
  return input.replace(/\D/g, "");
}

/** Normalize phone to E.164 format for Supabase Auth (e.g. +919876543210). */
export function normalizePhoneForE164(
  phone: string,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE
): string {
  const digits = phoneDigits(phone);
  if (digits.length === 0) return "";
  if (digits.startsWith(defaultCountryCode) && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.length === LOCAL_SUBSCRIBER_LENGTH) {
    return `+${defaultCountryCode}${digits}`;
  }
  if (!phone.startsWith("+")) return `+${digits}`;
  return `+${digits}`;
}

/** Strips spaces, dashes, and parentheses while preserving any "+" prefix. */
export function normalizePhoneInput(input: string): string {
  return input.replace(/[\s\-()]/g, "");
}

/**
 * Returns the canonical storage form for a phone number: digits only, with a
 * country-code prefix. Bare 10-digit inputs are prefixed with the default
 * country code; longer inputs (already country-coded) keep their digits.
 *
 * Examples (default country = "91"):
 * - "+91 98765 43210"   -> "919876543210"
 * - "9876543210"        -> "919876543210"
 * - "+919876543210"     -> "919876543210"
 * - "+1 (415) 555-1234" -> "14155551234"
 * - ""                  -> ""
 */
export function toCanonicalPhone(
  input: string,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE
): string {
  const digits = phoneDigits(input);
  if (digits.length === 0) return "";
  if (digits.length === LOCAL_SUBSCRIBER_LENGTH) {
    return `${defaultCountryCode}${digits}`;
  }
  return digits;
}

/**
 * Same as `toCanonicalPhone`, but returns `null` for empty / null / undefined
 * input so callers can pass the result straight into nullable DB columns.
 */
export function toCanonicalPhoneOrNull(
  input: string | null | undefined,
  defaultCountryCode: string = DEFAULT_COUNTRY_CODE
): string | null {
  if (input == null) return null;
  const canonical = toCanonicalPhone(input, defaultCountryCode);
  return canonical || null;
}

/** Formats a canonical DB phone value for display in text inputs. */
export function phoneForDisplay(stored: string | null | undefined): string {
  if (!stored?.trim()) return "";
  const digits = phoneDigits(stored);
  if (digits.length === 12 && digits.startsWith(DEFAULT_COUNTRY_CODE)) {
    const local = digits.slice(2);
    if (local.length === LOCAL_SUBSCRIBER_LENGTH) {
      return `+${DEFAULT_COUNTRY_CODE} ${local.slice(0, 5)} ${local.slice(5)}`;
    }
  }
  if (digits.length === LOCAL_SUBSCRIBER_LENGTH) {
    return `+${DEFAULT_COUNTRY_CODE} ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return stored;
}

/** Identifier shapes the auth flow knows how to canonicalize. */
export type AuthIdentifierKind = "email" | "phone";

export interface CanonicalAuthIdentifier {
  readonly kind: AuthIdentifierKind;
  readonly value: string;
}

/**
 * Reduce a free-form auth identifier (email or phone) to a canonical shape
 * suitable for equality comparison across the client/server boundary.
 *
 * - Emails are lower-cased and trimmed.
 * - Phones are reduced to the last 10 digits, matching the format-agnostic
 *   storage rule used by profile phone lookup.
 *
 * Returns `null` when the input is empty or, for phones, contains fewer than
 * 10 digits (i.e. not enough to compare meaningfully).
 */
export function canonicalizeAuthIdentifier(
  raw: string | null | undefined
): CanonicalAuthIdentifier | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    return { kind: "email", value: trimmed.toLowerCase() };
  }
  const last10 = phoneDigits(trimmed).slice(-LOCAL_SUBSCRIBER_LENGTH);
  if (last10.length < LOCAL_SUBSCRIBER_LENGTH) return null;
  return { kind: "phone", value: last10 };
}

/**
 * True when two auth identifiers refer to the same email or phone after
 * canonicalisation. When either side cannot be canonicalised (empty input,
 * partial phone, etc.) the function returns `true` so the caller does not
 * false-reject on missing data; the security-critical lookup must still be
 * driven by a trusted identifier.
 */
export function authIdentifiersAgree(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const ca = canonicalizeAuthIdentifier(a);
  const cb = canonicalizeAuthIdentifier(b);
  if (!ca || !cb) return true;
  return ca.kind === cb.kind && ca.value === cb.value;
}
