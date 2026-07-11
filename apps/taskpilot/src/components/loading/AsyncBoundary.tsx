"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

export interface AsyncBoundaryProps {
  /** True while there is no data yet (first load). */
  isLoading?: boolean;
  /** True during background refetch when prior data may still be shown. */
  isFetching?: boolean;
  isError?: boolean;
  error?: Error | null | unknown;
  /** Shown when isLoading && no children data path — shaped skeleton. */
  skeleton: ReactNode;
  /** Optional empty state when settled with no content (caller decides emptiness). */
  isEmpty?: boolean;
  empty?: ReactNode;
  errorFallback?: ReactNode;
  /** When refetching with content, dim children and show subtle busy. */
  children: ReactNode;
  className?: string;
  /** Keep showing children while fetching (default true). */
  keepPrevious?: boolean;
}

/**
 * Query-region gate: first load → skeleton; refetch with data → keep content + subtle busy;
 * empty/error → domain fallbacks. Never use bare "Loading…" text.
 */
export function AsyncBoundary({
  isLoading = false,
  isFetching = false,
  isError = false,
  error,
  skeleton,
  isEmpty = false,
  empty,
  errorFallback,
  children,
  className,
  keepPrevious = true,
}: AsyncBoundaryProps) {
  const firstLoad = isLoading && !keepPrevious ? true : isLoading;

  if (firstLoad) {
    return (
      <div role="status" aria-busy="true" aria-live="polite" className={className}>
        {skeleton}
      </div>
    );
  }

  if (isError) {
    if (errorFallback) return <>{errorFallback}</>;
    const message =
      error instanceof Error ? error.message : "Something went wrong. Please try again.";
    return (
      <div role="alert" className={cn("text-sm text-destructive", className)}>
        {message}
      </div>
    );
  }

  if (isEmpty && empty) {
    return <>{empty}</>;
  }

  const showRefetchBusy = keepPrevious && isFetching && !isLoading;

  return (
    <div
      className={cn("relative", className)}
      aria-busy={showRefetchBusy || undefined}
      role={showRefetchBusy ? "status" : undefined}
    >
      <div className={cn(showRefetchBusy && "opacity-70 transition-opacity motion-reduce:transition-none")}>
        {children}
      </div>
      {showRefetchBusy ? (
        <div className="pointer-events-none absolute right-2 top-2 flex items-center gap-2 rounded-md bg-background/80 px-2 py-1 text-xs text-muted-foreground shadow-sm">
          <LoadingSpinner size="sm" className="text-muted-foreground" />
          <span className="sr-only">Updating</span>
        </div>
      ) : null}
    </div>
  );
}
