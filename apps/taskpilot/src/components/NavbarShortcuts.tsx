"use client";

import Link from "next/link";
import { useUserPreferences } from "@/lib/hooks/useUserPreferences";
import { getAppById } from "@/config/app-drawer-config";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Compact app shortcut tiles displayed in the navbar for quick access.
 * Renders only apps the user has pinned as shortcuts.
 */
export default function NavbarShortcuts() {
  const { data: preferences, isLoading } = useUserPreferences();
  const shortcutIds = preferences?.app_shortcuts ?? [];

  if (isLoading || shortcutIds.length === 0) {
    return null;
  }

  const shortcuts = shortcutIds
    .map((id) => getAppById(id))
    .filter((app): app is NonNullable<typeof app> => app != null && app.enabled !== false);

  if (shortcuts.length === 0) {
    return null;
  }

  return (
    <nav
      className="flex items-center gap-1"
      aria-label="App shortcuts"
    >
      {shortcuts.map((app) => {
        const Icon = app.icon;
        const linkClass = cn(
          "flex h-8 w-8 items-center justify-center rounded-md",
          "text-muted-foreground hover:text-foreground",
          "hover:bg-accent/80 transition-colors",
          "outline-none focus-visible:ring-2 focus-visible:ring-ring"
        );
        const iconEl = <Icon className="h-4 w-4" aria-hidden="true" />;

        const link = app.external ? (
          <a
            href={app.href}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
            aria-label={`Open ${app.name}`}
          >
            {iconEl}
          </a>
        ) : (
          <Link href={app.href} className={linkClass} aria-label={`Open ${app.name}`}>
            {iconEl}
          </Link>
        );

        return (
          <Tooltip key={app.id}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="bottom">
              <p>{app.name}</p>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}
