import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import SettingsLayoutClient from "./SettingsLayoutClient";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  // Fetch user profile for header
  const normalizedEmail = user.email.toLowerCase().trim();
  const profileRow = await db
    .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1)
    .then((rows) => rows[0]);

  const displayName = profileRow?.displayName || user.email;

  return (
    <SettingsLayoutClient
      userName={displayName}
      userEmail={user.email}
      avatarUrl={profileRow?.avatarUrl}
    >
      {children}
    </SettingsLayoutClient>
  );
}

