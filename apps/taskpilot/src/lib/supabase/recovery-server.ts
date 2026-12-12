import { createClient } from "@supabase/supabase-js";

export function createSupabaseRecoveryServer() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error("Supabase recovery client is not configured");
  }

  return createClient(url, key, {
    auth: {
      flowType: "implicit",
      detectSessionInUrl: false,
      persistSession: false,
      autoRefreshToken: false,
      storageKey: "taskpilot-auth-recovery",
    },
  });
}
