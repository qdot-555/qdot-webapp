"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import HeaderActions from "@/components/HeaderActions";
import BackButton from "@/components/layout/BackButton";
import GlobalSearch from "@/components/search/GlobalSearch";
import { Suspense } from "react";
import WorkspaceSwitcher from "@/components/workspace/WorkspaceSwitcher";
import { resolveBackFallback } from "@/lib/back-navigation";
import { cn } from "@/lib/utils";
import { askAnywhereEnabled } from "@/lib/help/ask-enabled";

const FloatingChatHost = dynamic(
  () => import("@/components/chat/FloatingChatHost"),
  { ssr: false }
);

// The ask box, on every page but the dashboard (which has it on the page).
const AskAnywhere = dynamic(() => import("@/components/assistant/AskAnywhere"), {
  ssr: false,
});

interface DashboardHeaderProps {
  userId: string;
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
}

/**
 * App shell header: brand, workspace context, and global actions.
 */
export default function DashboardHeader({
  userId,
  userName,
  userEmail,
  avatarUrl,
}: DashboardHeaderProps) {
  const appName = process.env.NEXT_PUBLIC_APP_NAME || "TaskPilot";
  const pathname = usePathname();
  const backFallback = resolveBackFallback(pathname);

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-primary/20 bg-background/85 shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-primary/30 via-primary/10 to-transparent" />
        <div className="flex h-[3.25rem] items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            {backFallback && <BackButton fallbackHref={backFallback} />}

            <Link
              href="/dashboard"
              data-tour="dashboard-brand"
              className="group flex shrink-0 items-center gap-2.5 rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:border-primary/15 hover:bg-primary/[0.06]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/20 transition-transform group-hover:scale-[1.02]">
                <LayoutGrid className="h-5 w-5 text-primary" aria-hidden />
              </span>
              <span className="hidden flex-col sm:flex">
                <span className="text-sm font-semibold leading-none tracking-tight">
                  {appName}
                </span>
                <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Workspace
                </span>
              </span>
            </Link>

            <div
              className="hidden h-6 w-px shrink-0 bg-border/80 sm:block"
              aria-hidden
            />

            <div className="min-w-0 flex-1 sm:flex-initial">
              {/* The switcher reads the URL (useSearchParams), so it renders inside a Suspense boundary. */}
              <Suspense fallback={<div className="h-9 w-40 max-w-full rounded-lg border border-border/60 bg-muted/30" aria-hidden />}>
                <WorkspaceSwitcher
                  className={cn(
                    "h-9 max-w-full rounded-lg border border-border/60 bg-muted/30 px-2.5 shadow-sm",
                    "hover:bg-muted/50 data-[state=open]:bg-muted/60"
                  )}
                />
              </Suspense>
            </div>
          </div>

          <div className="min-w-0 flex-1 px-2 sm:max-w-md lg:flex-initial">
            <GlobalSearch />
          </div>

          <HeaderActions
            userName={userName}
            userEmail={userEmail}
            avatarUrl={avatarUrl}
            showWelcome={false}
          />
        </div>
      </header>
      <FloatingChatHost mode="staff" userId={userId} />
      {askAnywhereEnabled() && <AskAnywhere userId={userId} userName={userName} />}
    </>
  );
}
