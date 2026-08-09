import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import DashboardHeader from "@/app/dashboard/DashboardHeader";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { cn } from "@/lib/utils";

interface AuthenticatedAppShellProps {
  children: React.ReactNode;
  className?: string;
  mainClassName?: string;
}

/**
 * Shared authenticated app chrome: global header with toolbar (app drawer, notifications, user menu).
 * Use in route layouts for signed-in surfaces outside dashboard/board/reports/settings groups.
 */
export default async function AuthenticatedAppShell({
  children,
  className,
  mainClassName,
}: AuthenticatedAppShellProps) {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const profileRow = await db
    .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(eq(profiles.userId, user.id))
    .limit(1)
    .then((rows) => rows[0]);

  const displayName = profileRow?.displayName || user.email;

  return (
    <div
      className={cn(
        "flex min-h-screen flex-col bg-gradient-to-b from-primary/[0.04] to-background",
        className
      )}
    >
      <DashboardHeader
        userName={displayName}
        userEmail={user.email}
        avatarUrl={profileRow?.avatarUrl}
      />
      <main className={cn("flex min-h-0 flex-1 flex-col", mainClassName)}>{children}</main>
    </div>
  );
}
