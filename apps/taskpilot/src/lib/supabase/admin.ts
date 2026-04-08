import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Service-role client for server-side Storage (and other admin ops).
 * Returns null when not configured (local dev without keys).
 */
export function createSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
