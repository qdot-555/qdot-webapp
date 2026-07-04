import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { normalizePhoneForE164 } from "@/lib/auth/profile-lookup";

export interface SyncPhoneResult {
  readonly ok: boolean;
  readonly error?: string;
}

/**
 * Syncs a profile phone number onto the corresponding Supabase auth.users row.
 *
 * Phone OTP login requires the phone to exist on the same auth user as
 * profiles.user_id. Without this sync, signInWithOtp can create or authenticate
 * a separate phone-only auth identity.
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

  const { error } = await admin.auth.admin.updateUserById(userId, {
    phone: e164Phone,
    phone_confirm: true,
  });

  if (error) {
    console.error("[auth/sync-phone] updateUserById failed:", error.message);
    return { ok: false, error: error.message };
  }

  return { ok: true };
}
