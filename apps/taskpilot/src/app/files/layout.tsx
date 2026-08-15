import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { AccessDenied } from "@/components/access/AccessDenied";
import DashboardHeader from "@/app/dashboard/DashboardHeader";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { canAccessFileExplorer, getOrgContext, getServerUser } from "@/lib/auth";
import { FILE_EXPLORER_ENABLED } from "@/lib/files/feature";

export default async function FilesLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const profileRow = await db
    .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1)
    .then((rows) => rows[0]);
  const displayName = profileRow?.displayName || user.email;

  const header = (
    <DashboardHeader
      userName={displayName}
      userEmail={user.email}
      avatarUrl={profileRow?.avatarUrl}
    />
  );

  if (!FILE_EXPLORER_ENABLED) {
    return (
      <div className="flex min-h-screen flex-col bg-gradient-to-b from-primary/[0.04] to-background">
        {header}
        <div className="p-6">
          <AccessDenied
            icon="shield"
            title="Access Denied"
            description="The File Explorer is not enabled for this environment."
            primaryAction={{ href: "/dashboard", label: "Back to dashboard" }}
          />
        </div>
      </div>
    );
  }

  const org = await getOrgContext();
  if (!org?.orgId) {
    return (
      <div className="flex min-h-screen flex-col bg-gradient-to-b from-primary/[0.04] to-background">
        {header}
        <div className="p-6">
          <AccessDenied
            icon="alert"
            tone="warning"
            title="Organization required"
            description="Switch to an organization workspace to browse customer files."
            primaryAction={{ href: "/dashboard", label: "Back to dashboard" }}
          />
        </div>
      </div>
    );
  }

  if (!canAccessFileExplorer(org.role)) {
    return (
      <div className="flex min-h-screen flex-col bg-gradient-to-b from-primary/[0.04] to-background">
        {header}
        <div className="p-6">
          <AccessDenied
            icon="shield"
            title="Access Denied"
            description="Only owners and admins can browse customer files."
            primaryAction={{ href: "/dashboard", label: "Back to dashboard" }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-primary/[0.04] to-background">
      {header}
      <main className="flex-1">{children}</main>
    </div>
  );
}
