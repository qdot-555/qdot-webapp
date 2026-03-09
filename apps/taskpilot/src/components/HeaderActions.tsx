"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ChevronDown, LogOut, Settings, User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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

interface HeaderActionsProps {
  userName: string;
  userEmail: string;
}

/**
 * Get initials from a user name (first letter of first and last name)
 */
function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export default function HeaderActions({ userName, userEmail }: HeaderActionsProps) {
  return (
    <div className="flex items-center gap-2 sm:gap-3">
        {/* Welcome message - visible on larger screens */}
        <span className="text-sm text-muted-foreground hidden md:inline">
          Welcome, {userName}
        </span>

        {/* User Dropdown Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="relative flex items-center gap-2 px-2 py-1.5 h-auto"
              aria-label="Open user menu"
            >
              <Avatar className="h-8 w-8">
                <AvatarFallback className="text-xs font-medium bg-primary/10 text-primary">
                  {getInitials(userName)}
                </AvatarFallback>
              </Avatar>
              {/* Show name on small screens where welcome isn't visible */}
              <span className="text-sm font-medium hidden sm:inline md:hidden max-w-[120px] truncate">
                {userName}
              </span>
              <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Open user menu</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {/* User Info Header */}
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium leading-none">{userName}</p>
                <p className="text-xs leading-none text-muted-foreground truncate">
                  {userEmail}
                </p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />

            {/* Navigation Items */}
            <DropdownMenuGroup>
              <DropdownMenuItem asChild className="cursor-pointer">
                <a
                  href="/profile/standalone"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <User className="mr-2 h-4 w-4" aria-hidden="true" />
                  <span>Profile</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer">
                <Link href="/settings">
                  <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
                  <span>Settings</span>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />

            {/* Logout */}
            <DropdownMenuItem asChild className="cursor-pointer text-destructive focus:text-destructive">
              <form action="/logout" method="post" className="w-full">
                <button type="submit" className="flex w-full items-center">
                  <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                  <span>Log out</span>
                </button>
              </form>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Notifications */}
        <NotificationBell />

        {/* Separator - visible on larger screens */}
        <div className="hidden sm:block h-6 w-px bg-border" aria-hidden="true" />

        {/* App shortcuts - pinned apps for quick access */}
        <NavbarShortcuts />

        {/* App Drawer - Google-style apps grid */}
        <AppDrawer />
    </div>
  );
}

