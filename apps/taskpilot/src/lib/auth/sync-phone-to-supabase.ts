import { sql } from "drizzle-orm";
import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/data/store";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  LOCAL_SUBSCRIBER_LENGTH,
  normalizePhoneForE164,
  phoneDigits,
} from "@/lib/auth/phone";

export interface SyncPhoneResult {
  readonly ok: boolean;
  readonly error?: string;
}

interface ConflictingAuthUser extends Record<string, unknown> {
  id: string;
  email: string | null;
  profile_count: number;
}

/**
 * Syncs a profile phone number onto the corresponding Supabase auth.users row.
 *
 * Phone OTP login requires the phone to exist on the same auth user as
 * profiles.user_id. Without this sync, signInWithOtp can create or authenticate
 * a separate phone-only auth identity.
 *
 * If a prior OTP attempt left an orphan phone-only auth user (no email, no
 * profile) holding the number, that orphan is deleted so the phone can be
 * claimed by the real account.
 */
export async function syncPhoneToSupabaseAuth(
  userId: string,
  phone: string
): Promise<SyncPhoneResult> {
  const admin = createSupabaseAdmin();
  if (!admin) {
    return {
      ok: false,
      error: "Supabase admin client is not configured (SUPABASE_SERVICE_ROLE_KEY)",
    };
  }

  const e164Phone = normalizePhoneForE164(phone);
  if (!e164Phone) {
    return { ok: false, error: "Invalid phone number" };
  }

  const last10 = phoneDigits(e164Phone).slice(-LOCAL_SUBSCRIBER_LENGTH);
  if (last10.length !== LOCAL_SUBSCRIBER_LENGTH) {
    return { ok: false, error: "Invalid phone number" };
  }

  const reclaim = await reclaimOrphanPhoneHolders(admin, userId, last10);
  if (!reclaim.ok) {
    return reclaim;
  }

  const { data: current, error: getError } = await admin.auth.admin.getUserById(
    userId
  );
  if (getError) {
    console.error(
      "[auth/sync-phone] getUserById failed:",
      authErrorMessage(getError)
    );
    return {
      ok: false,
      error: authErrorMessage(getError) || "Failed to load auth user",
    };
  }

  const currentPhone = phoneDigits(current.user?.phone ?? "").slice(
    -LOCAL_SUBSCRIBER_LENGTH
  );
  if (
    currentPhone === last10 &&
    current.user?.phone_confirmed_at
  ) {
    return { ok: true };
  }

  const { error } = await admin.auth.admin.updateUserById(userId, {
    phone: e164Phone,
    phone_confirm: true,
  });

  if (error) {
    const message = authErrorMessage(error);
    console.error("[auth/sync-phone] updateUserById failed:", message);
    return {
      ok: false,
      error:
        message ||
        "Failed to prepare phone login. The number may already be linked to another account.",
    };
  }

  return { ok: true };
}

/**
 * Deletes orphan phone-only auth users holding `last10` so the target account
 * can claim the number. Returns an error if a non-orphan account owns it.
 */
async function reclaimOrphanPhoneHolders(
  admin: SupabaseClient,
  targetUserId: string,
  last10: string
): Promise<SyncPhoneResult> {
  let conflicts: ConflictingAuthUser[];
  try {
    const rows = await db.execute<ConflictingAuthUser>(sql`
      SELECT
        u.id::text AS id,
        u.email,
        (
          SELECT count(*)::int
          FROM profiles p
          WHERE p.user_id = u.id
        ) AS profile_count
      FROM auth.users u
      WHERE right(
          regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g'),
          ${LOCAL_SUBSCRIBER_LENGTH}
        ) = ${last10}
        AND u.id <> ${targetUserId}::uuid
    `);
    conflicts = Array.from(rows);
  } catch (err) {
    console.error("[auth/sync-phone] conflict lookup failed:", err);
    return {
      ok: false,
      error: "Failed to prepare phone login",
    };
  }

  for (const conflict of conflicts) {
    const isOrphan = !conflict.email && Number(conflict.profile_count) === 0;
    if (!isOrphan) {
      console.warn(
        "[auth/sync-phone] phone owned by another account:",
        conflict.id
      );
      return {
        ok: false,
        error:
          "This phone number is linked to another account. Please contact support.",
      };
    }

    console.warn(
      "[auth/sync-phone] deleting orphan phone auth user:",
      conflict.id
    );
    const { error: deleteError } = await admin.auth.admin.deleteUser(
      conflict.id
    );
    if (deleteError) {
      const message = authErrorMessage(deleteError);
      console.error("[auth/sync-phone] deleteUser failed:", message);
      return {
        ok: false,
        error: message || "Failed to reclaim phone number for login",
      };
    }
  }

  return { ok: true };
}

function authErrorMessage(error: { message?: string } | null | undefined): string {
  const message = error?.message?.trim() ?? "";
  // Supabase occasionally returns a useless "{}" message for unique conflicts.
  if (!message || message === "{}") return "";
  return message;
}
