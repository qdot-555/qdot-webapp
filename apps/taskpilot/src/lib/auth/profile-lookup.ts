import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

/**
 * Profile lookup utilities.
 *
 * Centralizes the logic for finding a profile by phone or email so the
 * MSG91 verify endpoint, the legacy phone -> email lookup, and any future
 * caller share one implementation (DRY).
 *
 * Phone numbers in legacy data are stored in arbitrary user-typed formats
 * (e.g. "+91 98765 43210", "9876543210", "+919876543210"). New writes go
 * through `toCanonicalPhone` so the database trends toward a single canonical
 * form, but lookups still compare on the digits-only suffix at the SQL layer
 * to remain format-agnostic for existing rows.
 */

export interface ProfileLookupResult {
  readonly userId: string | null;
  readonly email: string;
  readonly displayName: string | null;
  readonly phoneNumber: string | null;
  readonly activeWorkspaceId: string | null;
}

const PROFILE_COLUMNS = {
  userId: profiles.userId,
  email: profiles.email,
  displayName: profiles.displayName,
  phoneNumber: profiles.phoneNumber,
  activeWorkspaceId: profiles.activeWorkspaceId,
};

/**
 * Default country dialling code prepended to bare 10-digit numbers.
 * Matches the assumption used elsewhere in the app (login normaliser, signup
 * placeholders, MSG91 widget identifier, etc.).
 */
export const DEFAULT_COUNTRY_CODE = "91";

/** The local-subscriber suffix length used for format-agnostic matching. */
const LOCAL_SUBSCRIBER_LENGTH = 10;

/** Returns just the decimal digits from any phone-shaped string. */
export function phoneDigits(input: string | null | undefined): string {
  if (!input) return "";
  return input.replace(/\D/g, "");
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

/**
 * Looks up a profile by phone number, format-agnostic.
 *
 * Compares the *last 10 digits* of the input against the last 10 digits of
 * the stored value (after stripping all non-digit characters via Postgres
 * `regexp_replace`). This handles every common storage variant — "+91 98765
 * 43210", "+919876543210", "9876543210", "919876543210" — without requiring
 * a data migration.
 */
export async function findProfileByPhone(
  rawPhone: string
): Promise<ProfileLookupResult | null> {
  const digits = phoneDigits(rawPhone);
  if (digits.length < LOCAL_SUBSCRIBER_LENGTH) return null;

  const last10 = digits.slice(-LOCAL_SUBSCRIBER_LENGTH);

  const rows = await db
    .select(PROFILE_COLUMNS)
    .from(profiles)
    .where(
      sql`right(regexp_replace(coalesce(${profiles.phoneNumber}, ''), '[^0-9]', '', 'g'), ${LOCAL_SUBSCRIBER_LENGTH}) = ${last10}`
    )
    .limit(1);

  return rows[0] ?? null;
}

/** Look up a profile by case-insensitive email match. */
export async function findProfileByEmail(
  email: string
): Promise<ProfileLookupResult | null> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) return null;
  const rows = await db
    .select(PROFILE_COLUMNS)
    .from(profiles)
    .where(eq(profiles.email, normalized))
    .limit(1);
  return rows[0] ?? null;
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
 *   storage rule used by `findProfileByPhone`.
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
