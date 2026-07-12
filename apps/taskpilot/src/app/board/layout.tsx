import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import DashboardHeader from "../dashboard/DashboardHeader";

export default async function BoardLayout({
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
    <div className="flex h-screen flex-col overflow-hidden bg-gradient-to-b from-primary/[0.04] to-background">
      {/* Top Navigation Bar */}
      <DashboardHeader
        userName={displayName}
        userEmail={user.email}
        avatarUrl={profileRow?.avatarUrl}
      />

      {/* Page Content — flex column + min-h-0 so nested routes (e.g. workflow) can scroll with flex-1 overflow-y-auto */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  );
}

