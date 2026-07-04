"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let recoveryClient: SupabaseClient | null = null;

/**
 * Implicit-flow browser client used only for password recovery.
 *
 * The shared `@supabase/ssr` browser client forces PKCE. Recovery emails sent
 * with PKCE require a code verifier in the *same* browser storage that started
 * the flow — mail apps, other devices, and cleared storage all break that.
 *
 * Implicit recovery links embed tokens in the URL, so any browser can open them.
 */
export function createSupabaseRecoveryBrowser(): SupabaseClient {
  if (recoveryClient) return recoveryClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://stub.local";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "stub";

  recoveryClient = createClient(url, key, {
    auth: {
      flowType: "implicit",
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: true,
      storageKey: "taskpilot-auth-recovery",
    },
  });

  return recoveryClient;
}
