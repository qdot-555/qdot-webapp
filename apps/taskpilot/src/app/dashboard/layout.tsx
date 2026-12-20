import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import DashboardHeader from "./DashboardHeader";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const profileRow = await db
    .select({
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1)
    .then((rows) => rows[0]);

  const displayName = profileRow?.displayName || user.email;

  return (
    <div className="dashboard-night flex min-h-screen flex-col">
      {/* Top Navigation Bar */}
      <DashboardHeader
        userId={user.id}
        userName={displayName}
        userEmail={user.email}
        avatarUrl={profileRow?.avatarUrl}
      />

      {/* Page Content */}
      <main className="no-page-rise flex-1 overflow-x-clip">{children}</main>
    </div>
  );
}
