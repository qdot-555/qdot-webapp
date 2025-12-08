import { cookies } from "next/headers";
import { createSupabaseServer } from "./supabase/server";

export type AppUser = { readonly email: string };

// Returns a minimal AppUser in DEV mode (via env or cookie) and falls back to Supabase session.
export async function getServerUser(): Promise<AppUser | null> {
  const cookieStore = await cookies();
  const devBypass = process.env.DEV_MODE === "true" || cookieStore.get("dev_auth")?.value === "1";
  if (devBypass) {
    return { email: "dev@example.com" };
  }

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? { email: user.email ?? "" } : null;
}
