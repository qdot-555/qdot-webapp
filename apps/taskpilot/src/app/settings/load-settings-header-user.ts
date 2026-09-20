import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";

export type SettingsHeaderUser = {
  userId: string;
  userName: string;
  userEmail: string;
  avatarUrl: string | null;
};

/** Profile fields for the settings shell header (caller must already gate auth). */
export async function loadSettingsHeaderUser(): Promise<SettingsHeaderUser> {
  const user = await getServerUser();
  if (!user) {
    return { userId: "", userName: "", userEmail: "", avatarUrl: null };
  }

  const normalizedEmail = user.email.toLowerCase().trim();
  const profileRow = await db
    .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1)
    .then((rows) => rows[0]);

  return {
    userId: user.id,
    userName: profileRow?.displayName || user.email,
    userEmail: user.email,
    avatarUrl: profileRow?.avatarUrl ?? null,
  };
}
