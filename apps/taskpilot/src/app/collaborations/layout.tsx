import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import DashboardHeader from "../dashboard/DashboardHeader";

/** Same app chrome as the boards (header, workspace switcher) for every collaboration view. */
export default async function CollaborationsLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect("/login");
  const profileRow = await db
    .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(eq(profiles.email, user.email.toLowerCase().trim()))
    .limit(1)
    .then((rows) => rows[0]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <DashboardHeader
        userId={user.id}
        userName={profileRow?.displayName || user.email}
        userEmail={user.email}
        avatarUrl={profileRow?.avatarUrl}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
