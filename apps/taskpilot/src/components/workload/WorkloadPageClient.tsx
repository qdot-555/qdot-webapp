"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Info } from "lucide-react";
import { apiClient, ApiError } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import { useWorkload } from "@/lib/hooks/useWorkload";
import { useWorkspaces } from "@/lib/hooks/useWorkspaces";
import { WorkloadAssigneeTable } from "@/components/workload/WorkloadAssigneeTable";
import { WorkloadCharts } from "@/components/workload/WorkloadCharts";
import { WorkloadDashboardSkeleton } from "@/components/workload/WorkloadDashboardSkeleton";
import { WorkloadDrilldownSheet, type DrilldownState } from "@/components/workload/WorkloadDrilldownSheet";
import { WorkloadFilters } from "@/components/workload/WorkloadFilters";
import { WorkloadHeader } from "@/components/workload/WorkloadHeader";
import { WorkloadKpiCards } from "@/components/workload/WorkloadKpiCards";
import { WorklogInsights } from "@/components/workload/WorklogInsights";
import {
  parseWorkloadFilters,
  toSearchParams,
} from "@/lib/workload/dashboard";
import type { WorkloadFilters as WorkloadFiltersType } from "@/lib/workload/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type BoardRow = { id: string; name: string };
type MemberRow = { userId: string; displayName: string; avatarUrl?: string | null };

export default function WorkloadPageClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const { data: wsData, isLoading: wsLoading } = useWorkspaces();
  const activeWorkspaceId = wsData?.activeWorkspaceId;

  const filters = useMemo(
    () => parseWorkloadFilters(new URLSearchParams(searchParamsKey)),
    [searchParamsKey]
  );

  const setFilters = useCallback(
    (update: WorkloadFiltersType | ((prev: WorkloadFiltersType) => WorkloadFiltersType)) => {
      const prev = parseWorkloadFilters(new URLSearchParams(searchParams.toString()));
      const next = typeof update === "function" ? update(prev) : update;
      const qs = toSearchParams(next).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const [searchValue, setSearchValue] = useState("");
  const [drilldown, setDrilldown] = useState<DrilldownState>({
    open: false,
    assigneeUserId: null,
    bucket: "allOpen",
    title: "",
  });

  const { data: boardsRes, isLoading: boardsLoading } = useQuery({
    queryKey: ["boards", "workload"],
    queryFn: () => apiClient.get<{ ok: boolean; boards: BoardRow[] }>(API.BOARDS, API_ERRORS.BOARDS_LOAD),
    enabled: !!activeWorkspaceId,
  });

  const { data: membersRes, isLoading: membersLoading } = useQuery({
    queryKey: ["workspace-members", activeWorkspaceId],
    queryFn: () =>
      apiClient.get<{ ok: boolean; members: MemberRow[] }>(
        API.WORKSPACE_MEMBERS(activeWorkspaceId!),
        API_ERRORS.MEMBERS_LOAD
      ),
    enabled: !!activeWorkspaceId,
  });

  const boards = boardsRes?.boards ?? [];
  const members = membersRes?.members ?? [];

  const { data, isLoading, error, isError, refetch, isFetching } = useWorkload(activeWorkspaceId, filters);

  const errMessage = useMemo(() => {
    if (!isError || !error) return null;
    if (error instanceof ApiError) return error.message;
    return error instanceof Error ? error.message : "Something went wrong";
  }, [isError, error]);

  const boardOptions = useMemo(
    () => boards.map((board) => ({ value: board.id, label: board.name })),
    [boards]
  );
  const memberOptions = useMemo(
    () =>
      members.map((member) => ({
        value: member.userId,
        label: member.displayName,
      })),
    [members]
  );

  const boardLabel = filters.boardId
    ? boardOptions.find((board) => board.value === filters.boardId)?.label ?? "Selected board"
    : "All boards";
  const assigneeLabel = filters.assigneeUserId
    ? memberOptions.find((member) => member.value === filters.assigneeUserId)?.label ?? "Selected assignee"
    : "Everyone";

  const filteredAssignees = useMemo(() => {
    const search = searchValue.trim().toLowerCase();
    if (!data || !search) return data?.assignees ?? [];
    return data.assignees.filter((row) => (row.displayName ?? "").toLowerCase().includes(search));
  }, [data, searchValue]);

  if (wsLoading) {
    return (
      <div className="p-6">
        <WorkloadDashboardSkeleton />
      </div>
    );
  }

  if (!activeWorkspaceId) {
    return (
      <div className="p-6">
        <Alert>
          <AlertTitle>No active workspace</AlertTitle>
          <AlertDescription>Select a workspace first so workload analytics know which team to analyze.</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <WorkloadHeader
        asOf={data?.meta.asOf ?? null}
        boardLabel={boardLabel}
        assigneeLabel={data?.meta.selfScoped ? "You" : assigneeLabel}
        filters={filters}
        isFetching={isFetching}
        onRefresh={() => refetch()}
        selfScoped={Boolean(data?.meta.selfScoped)}
      />

      <div data-tour="reports-workload-filters">
        <WorkloadFilters
          filters={filters}
          boards={boardOptions}
          members={memberOptions}
          searchValue={searchValue}
          onSearchChange={setSearchValue}
          onFiltersChange={setFilters}
          isBoardsLoading={boardsLoading}
          isMembersLoading={membersLoading}
        />
      </div>

      <Alert>
        <Info className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>How this dashboard works</AlertTitle>
        <AlertDescription className="space-y-1 text-sm">
          <p>
            Due buckets use UTC day boundaries. Overdue means before today 00:00 UTC; due in the next 7 days means
            today through the next 7 UTC days.
          </p>
          <p>
            Completion-aware analytics use explicit task completion timestamps from done columns, and capacity uses
            persisted task-slot profiles per member.
          </p>
        </AlertDescription>
      </Alert>

      {isError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Could not load workload</AlertTitle>
          <AlertDescription className="flex flex-col gap-2">
            <span>{errMessage}</span>
            <button type="button" className="w-fit text-sm underline" onClick={() => refetch()}>
              Retry
            </button>
          </AlertDescription>
        </Alert>
      )}

      {isLoading && (
        <WorkloadDashboardSkeleton />
      )}

      {!isLoading && data && (
        <>
          <div data-tour="reports-workload-kpis">
            <WorkloadKpiCards data={data} />
          </div>

          <WorkloadCharts
            data={data}
            onOpenDrilldown={({ assigneeUserId, bucket, title }) =>
              setDrilldown({
                open: true,
                assigneeUserId,
                bucket,
                title,
              })
            }
          />

          <WorklogInsights data={data} />

          <div data-tour="reports-workload-table">
            <WorkloadAssigneeTable
              rows={filteredAssignees}
              searchValue={searchValue}
              onOpenDrilldown={({ assigneeUserId, bucket, title }) =>
                setDrilldown({
                  open: true,
                  assigneeUserId,
                  bucket,
                  title,
                })
              }
            />
          </div>

          <WorkloadDrilldownSheet
            workspaceId={activeWorkspaceId}
            boardId={filters.boardId}
            priority={filters.priority}
            includeCompleted={filters.includeCompleted}
            state={drilldown}
            onOpenChange={(open) => setDrilldown((current) => ({ ...current, open }))}
          />
        </>
      )}
    </div>
  );
}
