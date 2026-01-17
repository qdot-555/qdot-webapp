"use client";
import { createBrowserClient } from "@supabase/ssr";

export function createSupabaseBrowser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://stub.local";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "stub";
  return createBrowserClient(url, key);
}

