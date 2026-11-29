"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

/**
 * The in-app page shown before the current one, so a "Back" that returns to a known page can
 * pop history instead of pushing that page again. Pushing it again makes the browser's (and the
 * header's) Back return to where you just were, and round in circles: board → split view →
 * board → split view…
 *
 * Kept in memory for this tab (filled by NavigationTracker on every URL change); empty after a
 * full page load, when nothing about the history before is known.
 */
let current: string | null = null;
let previous: string | null = null;

export function recordLocation(href: string): void {
  if (href === current) return;
  previous = current;
  current = href;
}

/** Test hook. */
export function resetLocations(): void {
  current = null;
  previous = null;
}

/** Whether the page before this one is `href`: the same path and the same open task, if any. */
export function cameFrom(href: string): boolean {
  if (!previous) return false;
  const before = new URL(previous, "http://local");
  const target = new URL(href, "http://local");
  return (
    before.pathname === target.pathname &&
    (before.searchParams.get("task") ?? null) === (target.searchParams.get("task") ?? null)
  );
}

/**
 * Returns to `href`: back through history when that is where the user came from, otherwise by
 * replacing the current page with it (never adding one), so Back afterwards leaves the area.
 */
export function useReturnTo(href: string): () => void {
  const router = useRouter();
  return useCallback(() => {
    if (cameFrom(href) && window.history.length > 1) router.back();
    else router.replace(href, { scroll: false });
  }, [href, router]);
}
