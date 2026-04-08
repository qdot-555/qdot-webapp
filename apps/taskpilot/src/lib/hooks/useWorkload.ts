"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import type {
  WorkloadBucketKey,
  WorkloadDrilldownResponse,
  WorkloadFilters,
  WorkloadPriorityKey,
  WorkloadSuccessResponse,
} from "@/lib/workload/types";

export const workloadKeys = {
  all: ["workload"] as const,
  workspace: (workspaceId: string, filters: WorkloadFilters) =>
    [...workloadKeys.all, workspaceId, filters] as const,
  drilldown: (
    workspaceId: string,
    params: {
      boardId: string | null;
      assigneeUserId: string | null;
      bucket: WorkloadBucketKey;
      includeCompleted: boolean;
      priority: WorkloadPriorityKey | null;
    }
  ) => [...workloadKeys.all, "drilldown", workspaceId, params] as const,
};

function buildWorkloadUrl(workspaceId: string, filters: WorkloadFilters): string {
  const path = API.WORKSPACE_WORKLOAD(workspaceId);
  const params = new URLSearchParams();
  if (filters.boardId) params.set("boardId", filters.boardId);
  if (filters.assigneeUserId) params.set("assigneeUserId", filters.assigneeUserId);
  if (filters.priority) params.set("priority", filters.priority);
  if (filters.includeZeroTaskMembers) params.set("includeZeroTaskMembers", "true");
  if (filters.includeCompleted) params.set("includeCompleted", "true");
  params.set("rangePreset", filters.rangePreset);
  params.set("granularity", filters.granularity);
  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

function buildWorkloadDrilldownUrl(
  workspaceId: string,
  params: {
    boardId: string | null;
    assigneeUserId: string | null;
    bucket: WorkloadBucketKey;
    includeCompleted: boolean;
    priority: WorkloadPriorityKey | null;
  }
) {
  const path = API.WORKSPACE_WORKLOAD_DRILLDOWN(workspaceId);
  const query = new URLSearchParams();
  if (params.boardId) query.set("boardId", params.boardId);
  query.set("assigneeUserId", params.assigneeUserId ?? "unassigned");
  query.set("bucket", params.bucket);
  if (params.priority) query.set("priority", params.priority);
  if (params.includeCompleted) query.set("includeCompleted", "true");
  return `${path}?${query.toString()}`;
}

export function useWorkload(workspaceId: string | undefined, filters: WorkloadFilters) {
  const normalizedFilters: WorkloadFilters = {
    boardId: filters.boardId ?? null,
    assigneeUserId: filters.assigneeUserId ?? null,
    priority: filters.priority ?? null,
    includeZeroTaskMembers: filters.includeZeroTaskMembers ?? false,
    includeCompleted: filters.includeCompleted ?? false,
    rangePreset: filters.rangePreset ?? "30d",
    granularity: filters.granularity ?? "day",
  };

  return useQuery({
    queryKey: workloadKeys.workspace(workspaceId ?? "", normalizedFilters),
    queryFn: async (): Promise<WorkloadSuccessResponse> => {
      const path = buildWorkloadUrl(workspaceId!, normalizedFilters);
      return apiClient.get<WorkloadSuccessResponse>(path, API_ERRORS.WORKLOAD_LOAD);
    },
    enabled: !!workspaceId,
    staleTime: 1000 * 60 * 2,
  });
}

export function useWorkloadDrilldown(
  workspaceId: string | undefined,
  params: {
    boardId: string | null;
    assigneeUserId: string | null;
    bucket: WorkloadBucketKey;
    includeCompleted: boolean;
    priority: WorkloadPriorityKey | null;
  },
  enabled = true
) {
  const normalizedParams = {
    boardId: params.boardId ?? null,
    assigneeUserId: params.assigneeUserId ?? null,
    bucket: params.bucket,
    includeCompleted: params.includeCompleted ?? false,
    priority: params.priority ?? null,
  };

  return useQuery({
    queryKey: workloadKeys.drilldown(workspaceId ?? "", normalizedParams),
    queryFn: async (): Promise<WorkloadDrilldownResponse> => {
      const path = buildWorkloadDrilldownUrl(workspaceId!, normalizedParams);
      return apiClient.get<WorkloadDrilldownResponse>(path, API_ERRORS.WORKLOAD_LOAD);
    },
    enabled: !!workspaceId && enabled,
    staleTime: 1000 * 30,
  });
}
