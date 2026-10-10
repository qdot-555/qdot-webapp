"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChevronDown, LogOut, Settings, Sparkles, User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import AppDrawer from "@/components/AppDrawer";
import NavbarShortcuts from "@/components/NavbarShortcuts";
import NotificationBell from "@/components/NotificationBell";
import BrowserPushProvider from "@/components/push/BrowserPushProvider";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { HeaderToolbarGroup } from "@/components/layout/HeaderToolbar";
import { useProductTour } from "@/components/tour/ProductTourProvider";
import { formatDisplayName } from "@/lib/format-display-name";
import { cn } from "@/lib/utils";
import { APP_ROUTES } from "@/lib/app-routes";

interface HeaderActionsProps {
  userName: string;
  userEmail: string;
  avatarUrl?: string | null;
  /** Show “Welcome, …” in the bar (e.g. customer portal). Default false — dashboard greets on-page. */
  showWelcome?: boolean;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export default function HeaderActions({
  userName,
  userEmail,
  avatarUrl,
  showWelcome = false,
}: HeaderActionsProps) {
  const { startTour, canTakeTour } = useProductTour();
  const displayName = formatDisplayName(userName);
  const firstName = displayName.split(/\s+/)[0] || displayName;
  const photo =
    avatarUrl && /^https?:\/\/.+/.test(avatarUrl) ? avatarUrl : null;

  return (
    <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
      <BrowserPushProvider />
      {showWelcome && (
        <span className="hidden text-sm text-muted-foreground md:inline">
          Welcome,{" "}
          <span className="font-medium text-foreground">{displayName}</span>
        </span>
      )}

      <div
        className="flex items-center rounded-lg border border-border/70 bg-card/50 p-0.5 shadow-sm"
        role="group"
        aria-label="Theme and notifications"
      >
        <ThemeToggle />
        <NotificationBell />
      </div>

      <div className="h-7 w-px bg-border/60" aria-hidden />

      <HeaderToolbarGroup aria-label="Pinned app shortcuts">
        <NavbarShortcuts />
        <AppDrawer />
      </HeaderToolbarGroup>

      <div className="hidden h-7 w-px bg-border/80 sm:block" aria-hidden />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              "h-9 gap-2 rounded-lg border-border/70 bg-card/60 px-1.5 pr-2 shadow-sm",
              "hover:border-primary/25 hover:bg-primary/[0.04]"
            )}
            aria-label="Open user menu"
          >
            <Avatar className="h-7 w-7">
              {photo ? <AvatarImage src={photo} alt="" /> : null}
              <AvatarFallback className="bg-primary/15 text-xs font-semibold text-primary">
                {getInitials(displayName)}
              </AvatarFallback>
            </Avatar>
            <span className="hidden max-w-[7rem] truncate text-sm font-medium lg:inline">
              {firstName}
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium leading-none">{displayName}</p>
              <p className="truncate text-xs leading-none text-muted-foreground">
                {userEmail}
              </p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuItem
              className="cursor-pointer"
              disabled={!canTakeTour}
              onSelect={(event) => {
                event.preventDefault();
                if (canTakeTour) {
                  startTour();
                }
              }}
            >
              <Sparkles className="mr-2 h-4 w-4" aria-hidden />
              <span>Tour this page</span>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer">
              <a
                href="/profile/standalone"
                target="_blank"
                rel="noopener noreferrer"
              >
                <User className="mr-2 h-4 w-4" aria-hidden />
                <span>Profile</span>
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={APP_ROUTES.SETTINGS}>
                <Settings className="mr-2 h-4 w-4" aria-hidden />
                <span>Settings</span>
              </Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />

          <DropdownMenuItem
            asChild
            className="cursor-pointer text-destructive focus:text-destructive"
          >
            <form action="/logout" method="post" className="w-full">
              <button type="submit" className="flex w-full items-center">
                <LogOut className="mr-2 h-4 w-4" aria-hidden />
                <span>Log out</span>
              </button>
            </form>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
