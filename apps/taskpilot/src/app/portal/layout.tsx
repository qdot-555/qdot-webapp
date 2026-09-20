import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import HeaderActions from "@/components/HeaderActions";
import PortalChatMount from "@/components/chat/PortalChatMount";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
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

  return (
    <div className="flex min-h-screen flex-col bg-app-gradient">
      <header className="sticky top-0 z-40 w-full border-b border-primary/15 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex h-14 items-center justify-between px-4 lg:px-6">
          <div className="flex items-center gap-2">
            <Link
              href="/portal"
              className="flex items-center gap-2 font-semibold hover:opacity-80 transition-opacity"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                <LayoutGrid className="h-5 w-5 text-primary" />
              </span>
              <span className="hidden sm:inline">TaskPilot</span>
              <span className="text-muted-foreground text-sm font-normal hidden md:inline">
                — Customer Portal
              </span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <HeaderActions
              userName={displayName}
              userEmail={user.email}
              avatarUrl={profileRow?.avatarUrl}
              showWelcome
            />
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <PortalChatMount userId={user.id} />
    </div>
  );
}
