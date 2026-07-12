import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { getReportsHubContext } from "@/lib/reports/hub-context";
import DashboardHeader from "@/app/dashboard/DashboardHeader";
import ReportsHeader from "@/components/reports/ReportsHeader";
import ReportsSidebar from "@/components/reports/ReportsSidebar";

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const normalizedEmail = user.email.toLowerCase().trim();
  const profileRow = await db
    .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1)
    .then((rows) => rows[0]);

  const displayName = profileRow?.displayName || user.email;
  const hub = await getReportsHubContext();

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-primary/[0.04] to-background">
      <DashboardHeader
        userName={displayName}
        userEmail={user.email}
        avatarUrl={profileRow?.avatarUrl}
      />
      <ReportsHeader orgName={hub.orgName} />
      <div className="flex flex-1 flex-col md:flex-row">
        <ReportsSidebar role={hub.role} />
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}

