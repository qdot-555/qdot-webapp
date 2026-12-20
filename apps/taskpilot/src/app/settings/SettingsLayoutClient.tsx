"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import HeaderActions from "@/components/HeaderActions";
import BackButton from "@/components/layout/BackButton";
import GlobalSearch from "@/components/search/GlobalSearch";
import { resolveBackFallback } from "@/lib/back-navigation";
import { getSettingsPageMeta } from "@/lib/settings-page-meta";
import { cn } from "@/lib/utils";
import { askAnywhereEnabled } from "@/lib/help/ask-enabled";
import type { SettingsShell } from "@/config/settings-navigation";
import { APP_ROUTES } from "@/lib/app-routes";
import { useOrganizationSettingsScopeOptional } from "@/components/settings/OrganizationSettingsScope";
import SettingsSidebar from "./SettingsSidebar";

const FloatingChatHost = dynamic(
  () => import("@/components/chat/FloatingChatHost"),
  { ssr: false }
);

// The ask box, on every page but the dashboard (which has it on the page).
const AskAnywhere = dynamic(() => import("@/components/assistant/AskAnywhere"), {
  ssr: false,
});

interface SettingsLayoutClientProps {
  children: React.ReactNode;
  shell: SettingsShell;
  userId: string;
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
  /** Fallback org name when scope context is not ready yet. */
  organizationName?: string | null;
}

export default function SettingsLayoutClient({
  children,
  shell,
  userId,
  userName,
  userEmail,
  avatarUrl,
  organizationName,
}: SettingsLayoutClientProps) {
  const pathname = usePathname();
  const orgScope = useOrganizationSettingsScopeOptional();
  const resolvedOrgName = orgScope?.organizationName ?? organizationName;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pageMeta = getSettingsPageMeta(pathname, shell);
  const isOverview =
    shell === "personal"
      ? pathname === APP_ROUTES.SETTINGS
      : pathname === APP_ROUTES.ORG_SETTINGS_HUB;
  const backFallback = resolveBackFallback(pathname);
  const shellTitle =
    shell === "personal"
      ? "Settings"
      : resolvedOrgName
        ? `Organization Settings · ${resolvedOrgName}`
        : "Organization Settings";
  const navSheetTitle =
    shell === "personal" ? "Settings navigation" : "Organization settings navigation";

  return (
    // contain-paint keeps tall `main` content from expanding the document
    // scrollport (which would show a second window scrollbar beside `main`).
    <div className="flex h-dvh overflow-hidden contain-paint bg-muted/30">
      <div className="hidden md:flex md:w-72 md:flex-col md:border-r md:border-sidebar-border md:bg-sidebar">
        <SettingsSidebar shell={shell} organizationName={resolvedOrgName} />
      </div>

      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>{navSheetTitle}</SheetTitle>
          </SheetHeader>
          <SettingsSidebar
            shell={shell}
            organizationName={resolvedOrgName}
            onNavigate={() => setMobileMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="border-b border-border/80 bg-background/90 px-4 backdrop-blur-md lg:px-8">
          <div className="flex h-12 items-center justify-between gap-4">
            <div className="flex min-w-0 shrink items-center gap-3 overflow-hidden">
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 md:hidden"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={`Open ${navSheetTitle}`}
              >
                <Menu className="h-5 w-5" />
              </Button>

              {backFallback && <BackButton fallbackHref={backFallback} />}

              {!isOverview ? (
                <nav
                  aria-label="Breadcrumb"
                  className="hidden min-w-0 items-center gap-1 overflow-hidden text-xs text-muted-foreground sm:flex"
                >
                  {pageMeta.breadcrumbs.map((crumb, index) => {
                    const isLast = index === pageMeta.breadcrumbs.length - 1;
                    return (
                      <span
                        key={`${crumb.label}-${index}`}
                        className={cn(
                          "flex min-w-0 items-center gap-1",
                          isLast ? "shrink-0" : "shrink"
                        )}
                      >
                        {index > 0 ? (
                          <ChevronRight className="h-3 w-3 shrink-0 opacity-50" aria-hidden="true" />
                        ) : null}
                        {crumb.href && !isLast ? (
                          <Link
                            href={crumb.href}
                            className="truncate transition-colors hover:text-foreground"
                          >
                            {crumb.label}
                          </Link>
                        ) : (
                          <span
                            className={cn(
                              "truncate",
                              isLast ? "font-medium text-foreground" : ""
                            )}
                          >
                            {crumb.label}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </nav>
              ) : (
                <h1 className="text-base font-semibold">{shellTitle}</h1>
              )}
            </div>

            <div className="min-w-0 flex-1 px-2 md:max-w-sm">
              <GlobalSearch />
            </div>

            <HeaderActions
              userName={userName}
              userEmail={userEmail}
              avatarUrl={avatarUrl}
              showWelcome={false}
            />
          </div>

          {!isOverview ? (
            <div className="border-t border-border/60 pb-2 pt-2">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <h1 className="text-base font-semibold tracking-tight">
                  {pageMeta.title}
                </h1>
                {pageMeta.description ? (
                  <p className="text-xs text-muted-foreground sm:max-w-md sm:text-right line-clamp-1">
                    {pageMeta.description}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
          <div className="w-full px-4 py-3 lg:px-8 xl:px-10 lg:py-4">
            {children}
          </div>
        </main>
      </div>
      <FloatingChatHost mode="staff" userId={userId} />
      {askAnywhereEnabled() && <AskAnywhere userId={userId} userName={userName} />}
    </div>
  );
}
