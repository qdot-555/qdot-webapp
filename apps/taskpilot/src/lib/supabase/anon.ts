import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Stateless Supabase client for server-side auth operations that do not need
 * cookie-backed sessions (e.g. triggering OTP send).
 */
export function createSupabaseAnon(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error("Supabase URL and anon key must be configured");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
