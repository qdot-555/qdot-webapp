"use client";

import Link from "next/link";
import { LayoutGrid, ChevronRight } from "lucide-react";
import HeaderActions from "@/components/HeaderActions";
import WorkspaceSwitcher from "@/components/workspace/WorkspaceSwitcher";

interface DashboardHeaderProps {
  userName: string;
  userEmail: string;
}

/**
 * Dashboard header/navbar component
 * Displays the app branding, workspace switcher, and header actions
 */
export default function DashboardHeader({
  userName,
  userEmail,
}: DashboardHeaderProps) {
  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-14 items-center justify-between px-4 lg:px-6">
        {/* Left side - Logo/Brand + Workspace Switcher */}
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 font-semibold hover:opacity-80 transition-opacity"
          >
            <LayoutGrid className="h-5 w-5 text-primary" />
            <span className="hidden sm:inline">TaskPilot</span>
          </Link>

          {/* Separator */}
          <ChevronRight className="h-4 w-4 text-muted-foreground/50 hidden sm:block" />

          {/* Workspace Switcher */}
          <WorkspaceSwitcher />
        </div>

        {/* Right side - Header Actions */}
        <HeaderActions userName={userName} userEmail={userEmail} />
      </div>
    </header>
  );
}

