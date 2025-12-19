import { createSupabaseServer } from "./supabase/server";

export type AppUser = { readonly email: string };

/**
 * Returns the current authenticated user from Supabase session.
 * Returns null if not authenticated, triggering redirect to login.
 */
export async function getServerUser(): Promise<AppUser | null> {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user?.email) {
    return { email: user.email };
  }

  return null;
}
