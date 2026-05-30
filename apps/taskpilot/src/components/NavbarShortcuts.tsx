"use client";

import { usePathname } from "next/navigation";
import { useUserPreferences } from "@/lib/hooks/useUserPreferences";
import {
  getAppById,
  isAppDrawerHrefActive,
} from "@/config/app-drawer-config";
import { AppShortcutTile } from "@/components/layout/AppShortcutTile";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const MAX_VISIBLE_SHORTCUTS = 6;

/**
 * Compact app shortcut tiles displayed in the navbar for quick access.
 * Each pin uses the app's accent color from app-drawer-config (same as the apps menu).
 */
export default function NavbarShortcuts() {
  const pathname = usePathname();
  const { data: preferences, isLoading } = useUserPreferences();
  const shortcutIds = preferences?.app_shortcuts ?? [];

  if (isLoading || shortcutIds.length === 0) {
    return null;
  }

  const shortcuts = shortcutIds
    .map((id) => getAppById(id))
    .filter((app): app is NonNullable<typeof app> => app != null && app.enabled !== false)
    .slice(0, MAX_VISIBLE_SHORTCUTS);

  if (shortcuts.length === 0) {
    return null;
  }

  const overflow = shortcutIds.length - shortcuts.length;

  return (
    <nav className="flex items-center gap-1" aria-label="App shortcuts">
      {shortcuts.map((app) => {
        const active = isAppDrawerHrefActive(pathname, app.href);

        return (
          <Tooltip key={app.id}>
            <TooltipTrigger asChild>
              <span className="inline-flex">
                <AppShortcutTile app={app} active={active} variant="navbar" />
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-[200px]">
              <p className="font-medium">{app.name}</p>
              {app.description ? (
                <p className="text-xs text-muted-foreground">{app.description}</p>
              ) : null}
            </TooltipContent>
          </Tooltip>
        );
      })}
      {overflow > 0 && (
        <span
          className="px-1 text-[10px] font-medium text-muted-foreground"
          title={`${overflow} more pinned app${overflow === 1 ? "" : "s"} in the apps menu`}
        >
          +{overflow}
        </span>
      )}
    </nav>
  );
}
