"use client";

import { cn } from "@/lib/utils";

interface LoaderProps {
  /** What the transition is doing, announced to assistive tech. */
  label: string;
  /** Banner sits under the compact header. Pill floats over a wider canvas. */
  variant?: "banner" | "pill" | "skeleton";
  onDismiss?: () => void;
  className?: string;
}

/**
 * Transition indicator for view-mode changes and chat switching.
 */
export default function Loader({
  label,
  variant = "banner",
  onDismiss,
  className,
}: LoaderProps) {
  if (variant === "skeleton") {
    return (
      <div className={cn("space-y-2", className)} aria-hidden>
        <SkeletonRow />
        <SkeletonRow wide />
      </div>
    );
  }

  if (variant === "pill") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-primary/30 bg-card/95 px-4 py-2 text-xs text-foreground shadow-lg backdrop-blur-md",
          className
        )}
      >
        <Spinner />
        <span>{label}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "relative flex items-center justify-between gap-2 overflow-hidden border-b border-primary/20 bg-primary/10 px-3.5 py-1.5 text-[11px] text-foreground",
        className
      )}
    >
      <span className="flex min-w-0 items-center gap-2 font-medium">
        <Spinner />
        <span className="truncate">{label}</span>
      </span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 font-semibold text-primary underline underline-offset-2 hover:text-foreground"
        >
          Hide
        </button>
      ) : null}
      <span
        aria-hidden
        className="chat-shimmer pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-foreground/[0.06] to-transparent"
      />
    </div>
  );
}

function Spinner() {
  return (
    <span
      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none"
      aria-hidden
    />
  );
}

function SkeletonRow({ wide = false }: { wide?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-lg border border-dashed border-border bg-muted/40 p-3">
      <div className="flex items-center gap-2">
        <span className="h-4 w-4 rounded-full bg-muted-foreground/20" />
        <span className="h-2.5 w-28 rounded bg-muted-foreground/20" />
      </div>
      <div className="mt-2 h-2 w-full rounded bg-muted-foreground/15" />
      <div
        className={cn(
          "mt-2 h-2 rounded bg-muted-foreground/15",
          wide ? "w-4/5" : "w-2/3"
        )}
      />
      <span
        aria-hidden
        className="chat-shimmer pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-foreground/[0.05] to-transparent"
      />
    </div>
  );
}
