import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import {
  LOCAL_SUBSCRIBER_LENGTH,
  phoneDigits,
} from "@/lib/auth/phone";

// Re-export client-safe phone helpers so server callers can keep a single import.
export {
  DEFAULT_COUNTRY_CODE,
  LOCAL_SUBSCRIBER_LENGTH,
  phoneDigits,
  normalizePhoneForE164,
  normalizePhoneInput,
  toCanonicalPhone,
  toCanonicalPhoneOrNull,
  phoneForDisplay,
  canonicalizeAuthIdentifier,
  authIdentifiersAgree,
  type AuthIdentifierKind,
  type CanonicalAuthIdentifier,
} from "@/lib/auth/phone";

/**
 * Profile lookup utilities (server-only).
 *
 * Centralizes the logic for finding a profile by phone or email so auth
 * endpoints share one implementation (DRY).
 *
 * Phone numbers in legacy data are stored in arbitrary user-typed formats.
 * Lookups compare on the digits-only suffix at the SQL layer to remain
 * format-agnostic for existing rows.
 *
 * Pure phone helpers live in `./phone` so client components never import this
 * module (it pulls in `postgres` via the DB client).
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
 * Looks up a profile by phone number, format-agnostic.
 *
 * Compares the *last 10 digits* of the input against the last 10 digits of
 * the stored value (after stripping all non-digit characters via Postgres
 * `regexp_replace`). This handles every common storage variant — "+91 98765
 * 43210", "+919876543210", "9876543210", "919876543210" — without requiring
 * a data migration.
 */
export async function findProfilesByPhone(
  rawPhone: string
): Promise<ProfileLookupResult[]> {
  const digits = phoneDigits(rawPhone);
  if (digits.length < LOCAL_SUBSCRIBER_LENGTH) return [];

  const last10 = digits.slice(-LOCAL_SUBSCRIBER_LENGTH);

  return db
    .select(PROFILE_COLUMNS)
    .from(profiles)
    .where(
      sql`right(regexp_replace(coalesce(${profiles.phoneNumber}, ''), '[^0-9]', '', 'g'), ${LOCAL_SUBSCRIBER_LENGTH}) = ${last10}`
    );
}

export async function findProfileByPhone(
  rawPhone: string
): Promise<ProfileLookupResult | null> {
  const rows = await findProfilesByPhone(rawPhone);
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
