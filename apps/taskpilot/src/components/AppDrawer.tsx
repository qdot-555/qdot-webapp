"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Star } from "lucide-react";
import { getEnabledApps, type AppDrawerItem } from "@/config/app-drawer-config";
import { useUserPreferences, useUpdateUserPreferences } from "@/lib/hooks/useUserPreferences";
import { cn } from "@/lib/utils";

/**
 * Google-style 3x3 dots grid icon
 * Mimics Google's app drawer icon with 9 circular dots
 */
function AppsGridIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      {/* Row 1 */}
      <circle cx="5" cy="5" r="2" />
      <circle cx="12" cy="5" r="2" />
      <circle cx="19" cy="5" r="2" />
      {/* Row 2 */}
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
      {/* Row 3 */}
      <circle cx="5" cy="19" r="2" />
      <circle cx="12" cy="19" r="2" />
      <circle cx="19" cy="19" r="2" />
    </svg>
  );
}

interface AppTileProps {
  app: AppDrawerItem;
  onClick?: () => void;
  isShortcut: boolean;
  onToggleShortcut: (appId: string) => void;
}

/**
 * Individual app tile component for the app drawer
 */
function AppTile({ app, onClick, isShortcut, onToggleShortcut }: AppTileProps) {
  const Icon = app.icon;

  const handleShortcutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onToggleShortcut(app.id);
  };

  const content = (
    <div
      className={cn(
        "group relative flex flex-col items-center justify-center gap-2 rounded-lg p-3",
        "transition-all duration-200 ease-in-out",
        "hover:bg-accent hover:scale-105",
        "cursor-pointer select-none"
      )}
    >
      {/* Shortcut toggle - top right (always visible when pinned, else on hover) */}
      <button
        type="button"
        onClick={handleShortcutClick}
        className={cn(
          "absolute top-1.5 right-1.5 p-1 rounded-md transition-opacity",
          isShortcut ? "opacity-100" : "opacity-0 group-hover:opacity-100",
          "hover:bg-background/80",
          "outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
        )}
        aria-label={isShortcut ? `Remove ${app.name} from shortcuts` : `Add ${app.name} to shortcuts`}
      >
        <Star
          className={cn("h-3.5 w-3.5", isShortcut ? "fill-amber-400 text-amber-500" : "text-muted-foreground")}
          aria-hidden="true"
        />
      </button>

      {/* Icon Container */}
      <div
        className={cn(
          "flex h-12 w-12 items-center justify-center rounded-full",
          "transition-transform duration-200 group-hover:scale-110",
          app.color || "bg-primary/10 text-primary"
        )}
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      {/* App Name */}
      <span className="text-xs font-medium text-center leading-tight max-w-[72px] truncate">
        {app.name}
      </span>
    </div>
  );

  const linkProps = {
    onClick,
    className: "outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg",
  };

  return app.external ? (
    <a href={app.href} target="_blank" rel="noopener noreferrer" {...linkProps}>
      {content}
    </a>
  ) : (
    <Link href={app.href} {...linkProps}>
      {content}
    </Link>
  );
}

/**
 * Google-style App Drawer Component
 *
 * Displays a grid of application tiles in a popover, triggered by a 3x3 grid icon.
 * Similar to Google's app drawer found in the header of Google services.
 * Users can star apps to add them as shortcuts in the navbar.
 */
export default function AppDrawer() {
  const [open, setOpen] = useState(false);
  const apps = getEnabledApps();
  const { data: preferences } = useUserPreferences();
  const updatePreferences = useUpdateUserPreferences();

  const shortcutIds = preferences?.app_shortcuts ?? [];

  const handleAppClick = () => {
    setOpen(false);
  };

  const handleToggleShortcut = (appId: string) => {
    const isCurrentlyShortcut = shortcutIds.includes(appId);
    const nextShortcuts = isCurrentlyShortcut
      ? shortcutIds.filter((id) => id !== appId)
      : [...shortcutIds, appId];

    updatePreferences.mutate(
      { patch: { app_shortcuts: nextShortcuts }, silent: true }
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "h-10 w-10 rounded-full",
            "text-muted-foreground hover:text-foreground",
            "hover:bg-accent/80 active:bg-accent",
            "transition-colors duration-200",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          )}
          aria-label="Open apps menu"
        >
          <AppsGridIcon className="h-[22px] w-[22px]" />
          <span className="sr-only">Apps</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className={cn(
          "w-[280px] sm:w-[320px] p-3",
          "max-h-[400px] overflow-y-auto"
        )}
      >
        {/* Header */}
        <div className="mb-3 pb-2 border-b">
          <h3 className="text-sm font-semibold text-foreground">Apps</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Star apps to add them to the navbar
          </p>
        </div>

        {/* App Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
          {apps.map((app) => (
            <AppTile
              key={app.id}
              app={app}
              onClick={handleAppClick}
              isShortcut={shortcutIds.includes(app.id)}
              onToggleShortcut={handleToggleShortcut}
            />
          ))}
        </div>

        {/* Footer (optional) */}
        {apps.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            No apps available
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

