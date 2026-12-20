import type { ReactNode } from "react";
import { AuthBrandingPanel, AuthMobileHeader } from "@/components/auth/AuthBrandingPanel";
import { ThemeToggleCorner } from "@/components/theme/ThemeToggleCorner";
import { cn } from "@/lib/utils";

interface AuthLayoutProps {
  children: ReactNode;
  /** Classes for the right-hand content column (e.g. scroll on long forms) */
  className?: string;
  /** Override default `max-w-md` for wider forms (e.g. onboarding profile) */
  contentClassName?: string;
  /** Use parent height instead of viewport height (e.g. inside authenticated app shell) */
  embedded?: boolean;
}

/** Shared gradient shell for login/signup auth pages */
function AuthGradientBackground() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-indigo-950 via-indigo-800 to-violet-200 md:bg-gradient-to-r md:from-indigo-950 md:via-indigo-700 md:via-45% md:to-violet-100 dark:from-slate-950 dark:via-indigo-950 dark:to-violet-950 dark:md:from-slate-950 dark:md:via-indigo-950 dark:md:to-violet-950"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_15%_20%,oklch(0.55_0.18_265/0.45),transparent_50%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_85%_80%,oklch(0.92_0.04_300/0.9),transparent_55%)] md:opacity-100 opacity-60"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.12] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]"
      />
    </>
  );
}

export function AuthLayout({
  children,
  className,
  contentClassName,
  embedded = false,
}: AuthLayoutProps) {
  const heightClass = embedded ? "min-h-full" : "min-h-screen";

  return (
    <div className={cn("auth-classic relative overflow-hidden", heightClass)}>
      <AuthGradientBackground />

      <div className={cn("relative z-10 grid grid-cols-1", heightClass, "md:grid-cols-2")}>
        <AuthBrandingPanel />

        <div
          className={cn(
            "relative flex flex-col items-center justify-center p-6 sm:p-8",
            "md:bg-gradient-to-l md:from-background/90 md:via-background/80 md:to-background/40 md:backdrop-blur-[2px]",
            className
          )}
        >
          {/* Signed-out pages have no app header, so the theme switch lives in
              the corner of the form column instead. Embedded use (onboarding)
              sits inside the authenticated shell, which already has one. */}
          {!embedded && <ThemeToggleCorner />}

          <div className={cn("w-full max-w-md", contentClassName)}>
            <AuthMobileHeader />
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthLayoutFallback() {
  return (
    <div className="auth-classic relative min-h-screen overflow-hidden">
      <AuthGradientBackground />

      <div className="relative z-10 grid min-h-screen grid-cols-1 md:grid-cols-2">
        <div className="relative hidden md:flex flex-col p-10">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded bg-white/20 animate-pulse" />
              <div className="h-7 w-32 rounded bg-white/20 animate-pulse" />
            </div>
            <div className="h-9 w-3/4 max-w-sm rounded bg-white/15 animate-pulse" />
            <div className="h-4 w-full max-w-md rounded bg-white/10 animate-pulse" />
            <div className="mt-8 space-y-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-4">
                  <div className="h-10 w-10 shrink-0 rounded-lg bg-white/10 animate-pulse" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-28 rounded bg-white/15 animate-pulse" />
                    <div className="h-3 w-full rounded bg-white/10 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center p-6 sm:p-8 md:bg-gradient-to-l md:from-background/90 md:via-background/80 md:to-background/40">
          <div className="mb-6 flex gap-2 md:hidden">
            <div className="h-7 w-7 rounded bg-white/30 animate-pulse" />
            <div className="h-6 w-24 rounded bg-white/30 animate-pulse" />
          </div>
          <div className="w-full max-w-md space-y-4 rounded-xl border border-white/60 bg-card/95 p-6 shadow-lg backdrop-blur-sm">
            <div className="h-8 w-28 rounded bg-muted animate-pulse" />
            <div className="h-4 w-48 rounded bg-muted animate-pulse" />
            <div className="space-y-3 pt-4">
              <div className="h-11 w-full rounded-md bg-muted animate-pulse" />
              <div className="h-11 w-full rounded-md bg-muted animate-pulse" />
              <div className="h-10 w-full rounded-md bg-muted animate-pulse" />
              <div className="h-10 w-full rounded-md bg-muted animate-pulse" />
              <div className="h-11 w-full rounded-md bg-muted animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
