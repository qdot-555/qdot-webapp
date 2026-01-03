"use server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

type CookieOpts = Partial<{
  domain: string;
  expires: Date;
  httpOnly: boolean;
  maxAge: number;
  path: string;
  sameSite: "lax" | "strict" | "none";
  secure: boolean;
}>;

export async function createSupabaseServer() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            try {
              cookieStore.set({ name, value, ...(options as CookieOpts) });
            } catch {}
          }
        },
      },
    }
  );
  return supabase;
}

