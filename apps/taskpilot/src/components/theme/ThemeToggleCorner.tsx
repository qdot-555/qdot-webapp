"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * One-click light/dark switch parked in the top-right corner of a page.
 *
 * Signed-out screens have no app header to hang the toolbar `ThemeToggle` off,
 * so they place this instead. It deliberately does *not* go through
 * `useApplyAppTheme`: that writes the choice to the signed-in user's
 * preferences, and there is no user yet on a login or signup screen. Here the
 * switch only has to change what is on screen, which `next-themes` persists to
 * local storage on its own.
 *
 * The icon swaps with the `dark:` variant rather than by reading the resolved
 * theme, because that value is only known after hydration and branching on it
 * in the markup would mismatch the server render. Which way the click goes is
 * decided in the handler, where reading it is safe.
 */
export function ThemeToggleCorner({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();

  function toggleTheme() {
    // `resolvedTheme` is undefined until next-themes has read storage, and the
    // class on <html> is what the user is actually looking at, so trust that.
    const isDark =
      resolvedTheme === undefined
        ? document.documentElement.classList.contains("dark")
        : resolvedTheme === "dark";
    setTheme(isDark ? "light" : "dark");
  }

  return (
    <div
      className={cn(
        "absolute top-4 right-4 z-20 rounded-lg border border-border/60 bg-card/70 p-0.5 shadow-sm backdrop-blur-sm",
        className
      )}
    >
      <Button
        variant="ghost"
        size="icon"
        onClick={toggleTheme}
        aria-label="Toggle dark mode"
        title="Toggle dark mode"
        className={cn(
          "h-9 w-9 shrink-0 rounded-md text-muted-foreground",
          "hover:bg-background/90 hover:text-foreground"
        )}
      >
        <Sun className="h-4 w-4 dark:hidden" aria-hidden />
        <Moon className="hidden h-4 w-4 dark:block" aria-hidden />
      </Button>
    </div>
  );
}

export default ThemeToggleCorner;
