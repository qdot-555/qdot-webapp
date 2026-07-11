"use client";

import type { ReactNode } from "react";
import { AsyncBoundary } from "@/components/loading";
import ReportsSkeleton from "@/components/reports/ReportsSkeleton";
import ReportsFilterBar from "@/components/reports/ReportsFilterBar";
import type { ReportCommonFilters } from "@/lib/reports/types";

interface ReportsQueryShellProps {
  filters: ReportCommonFilters;
  onChange: (next: ReportCommonFilters) => void;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  hasData: boolean;
  children: ReactNode;
  errorMessage?: string;
}

/**
 * Shared reports region: filter bar stays mounted; first load uses skeleton;
 * filter refetch keeps previous data with subtle busy via AsyncBoundary.
 */
export function ReportsQueryShell({
  filters,
  onChange,
  isLoading,
  isFetching,
  isError,
  error,
  hasData,
  children,
  errorMessage = "Could not load report.",
}: ReportsQueryShellProps) {
  return (
    <div className="space-y-4">
      <ReportsFilterBar filters={filters} onChange={onChange} />
      <AsyncBoundary
        isLoading={isLoading && !hasData}
        isFetching={isFetching}
        isError={isError || (!isLoading && !hasData)}
        error={error}
        skeleton={<ReportsSkeleton />}
        errorFallback={
          <p className="text-sm text-destructive">
            {error instanceof Error ? error.message : errorMessage}
          </p>
        }
      >
        {children}
      </AsyncBoundary>
    </div>
  );
}
