"use client";

import { Activity, Clock3, RefreshCcw, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatRelativeTimestamp, formatWorkloadTimestamp } from "@/lib/workload/dashboard";
import type { WorkloadFilters } from "@/lib/workload/types";

export function WorkloadHeader({
  asOf,
  boardLabel,
  assigneeLabel,
  filters,
  isFetching,
  onRefresh,
  selfScoped = false,
}: {
  asOf: string | null;
  boardLabel: string;
  assigneeLabel: string;
  filters: WorkloadFilters;
  isFetching: boolean;
  onRefresh: () => void;
  /** Members/viewers only see their own assigned workload. */
  selfScoped?: boolean;
}) {
  const lastUpdated = asOf ? formatWorkloadTimestamp(asOf) : "Waiting for first load";
  const freshness = asOf ? formatRelativeTimestamp(asOf) : "soon";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {selfScoped ? "Your workload" : "Workload Dashboard"}
            </h1>
            {asOf && (
              <Badge variant="outline" className="gap-1">
                <Clock3 className="h-3.5 w-3.5" />
                Updated {freshness}
              </Badge>
            )}
            {filters.includeCompleted && <Badge variant="secondary">Completed included</Badge>}
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {selfScoped
              ? "Track the tasks assigned to you, what’s overdue, and how your load is changing."
              : "See who is overloaded, what needs attention next, and how workload is changing across this workspace."}
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={onRefresh} loading={isFetching} loadingText="Refreshing">
          <RefreshCcw className="h-4 w-4" />
          Refresh data
        </Button>
      </div>

      <Card className="border-dashed">
        <CardContent className="grid gap-3 pt-6 md:grid-cols-2 xl:grid-cols-4">
          <div className="flex items-start gap-3">
            <Activity className="mt-0.5 h-4 w-4 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Scope</p>
              <p className="text-sm font-medium">{boardLabel}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Users className="mt-0.5 h-4 w-4 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Assignee</p>
              <p className="text-sm font-medium">{assigneeLabel}</p>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Buckets</p>
            <p className="text-sm font-medium">UTC-based due windows</p>
          </div>
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">As of</p>
            <p className="text-sm font-medium">{lastUpdated}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
