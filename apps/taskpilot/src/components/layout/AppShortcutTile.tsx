"use client";

import Link from "next/link";
import type { AppDrawerItem } from "@/config/app-drawer-config";
import { cn } from "@/lib/utils";

interface AppShortcutTileProps {
  app: AppDrawerItem;
  active?: boolean;
  /** Compact icon-only tile for the navbar toolbar */
  variant?: "navbar" | "drawer";
}

/**
 * Shared visual for pinned app shortcuts — color-coded like the apps drawer.
 */
export function AppShortcutTile({
  app,
  active = false,
  variant = "navbar",
}: AppShortcutTileProps) {
  const Icon = app.icon;
  const accent = app.color ?? "bg-primary/10 text-primary";

  const tileClass = cn(
    "relative flex shrink-0 items-center justify-center rounded-lg",
    "transition-all duration-200 ease-out active:scale-95",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
    accent,
    variant === "navbar" &&
      "h-9 w-9 hover:-translate-y-0.5 hover:scale-105 hover:shadow-elevation-2 hover:brightness-[1.03]",
    variant === "drawer" &&
      "h-12 w-12 rounded-full hover:-translate-y-0.5 hover:scale-110 hover:shadow-elevation-2",
    active &&
      "ring-2 ring-primary/50 ring-offset-1 ring-offset-background shadow-sm brightness-[1.05]"
  );

  const iconSize = variant === "navbar" ? "h-4 w-4" : "h-6 w-6";

  const inner = (
    <>
      <Icon className={iconSize} aria-hidden />
      {active && variant === "navbar" && (
        <span
          className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-primary"
          aria-hidden
        />
      )}
    </>
  );

  const label = `Open ${app.name}`;

  if (app.external) {
    return (
      <a
        href={app.href}
        target="_blank"
        rel="noopener noreferrer"
        className={tileClass}
        aria-label={label}
        aria-current={active ? "page" : undefined}
      >
        {inner}
      </a>
    );
  }

  return (
    <Link
      href={app.href}
      className={tileClass}
      aria-label={label}
      aria-current={active ? "page" : undefined}
    >
      {inner}
    </Link>
  );
}
