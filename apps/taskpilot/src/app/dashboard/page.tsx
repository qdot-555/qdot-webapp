import Image from "next/image";
import Link from "next/link";
import { AlertCircle, Building2 } from "lucide-react";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { formatDisplayName } from "@/lib/format-display-name";
import { getDashboardGreeting } from "@/lib/dashboard-greeting";
import HomeAssistant from "@/components/dashboard/HomeAssistant";
import PendingInvitationsBanner from "@/components/invitations/PendingInvitationsBanner";
import { Button } from "@/components/ui/button";

export default async function DashboardPage() {
  const ctx = await getUserContext();

  let profileIncomplete = false;

  if (ctx?.id) {
    const profileRow = await db
      .select({
        displayName: profiles.displayName,
        phoneNumber: profiles.phoneNumber,
        pinCode: profiles.pinCode,
      })
      .from(profiles)
      .where(eq(profiles.userId, ctx.id))
      .limit(1)
      .then((rows) => rows[0]);

    profileIncomplete =
      !profileRow?.phoneNumber?.trim() || !profileRow?.pinCode?.trim();
  }

  const rawName =
    ctx?.profile?.displayName?.trim() || ctx?.email?.split("@")[0] || "";
  const fullName = formatDisplayName(rawName);
  const greeting = getDashboardGreeting();

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <header
        className="pt-10 text-center sm:pt-14"
        data-tour="dashboard-greeting"
      >
        <div className="relative mx-auto mb-7 flex h-24 w-24 items-center justify-center">
          <span
            aria-hidden
            className="absolute inset-2 rounded-full bg-primary/25 blur-2xl"
          />
          <span className="relative flex h-24 w-24 items-center justify-center rounded-full border border-primary/30 bg-card ring-4 ring-primary/10">
            <Image
              src="/assistant-bot.png"
              alt=""
              width={256}
              height={256}
              priority
              className="h-16 w-16 select-none"
            />
          </span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.08]">
          {fullName ? `${greeting}, ${fullName}` : greeting}
        </h1>
        <p className="mx-auto mt-5 max-w-lg text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
          Ask a question and get the page that answers it. Say what you want made,
          and see it before it happens.
        </p>
        {!ctx?.activeWorkspace && (
          <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
            <Building2 className="h-3.5 w-3.5" aria-hidden />
            Choose a workspace from the header to get started.
          </p>
        )}
      </header>

      <section className="mt-10 sm:mt-12" aria-label="Ask about this app">
        <HomeAssistant name={fullName} />
      </section>

      <div className="mt-12 space-y-8">
        <PendingInvitationsBanner />

        {profileIncomplete && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden
              />
              <div>
                <p className="text-sm font-medium">Finish your profile</p>
                <p className="text-sm text-muted-foreground">
                  Add your phone number and PIN so teammates can reach you and
                  location details stay on file.
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" className="shrink-0" asChild>
              <Link href="/settings/profile">Complete profile</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
