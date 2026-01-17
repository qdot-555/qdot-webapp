"use client";

import { useQuery, useMutation, useQueryClient, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { organizationKeys } from "./useWorkspaces";

// ============================================================================
// Types
// ============================================================================

export interface Branch {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  type: "department" | "office" | "team" | "custom";
  parentBranchId: string | null;
  position: number;
  settings: Record<string, unknown>;
  isActive: boolean;
  memberCount: number;
  childBranchCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBranchInput {
  name: string;
  description?: string;
  type?: "department" | "office" | "team" | "custom";
  parentBranchId?: string | null;
  settings?: Record<string, unknown>;
}

export interface UpdateBranchInput {
  name?: string;
  description?: string | null;
  type?: "department" | "office" | "team" | "custom";
  parentBranchId?: string | null;
  position?: number;
  settings?: Record<string, unknown>;
  isActive?: boolean;
}

// ============================================================================
// Query Keys
// ============================================================================

export const branchKeys = {
  all: ["branches"] as const,
  forOrg: (orgId: string) => [...branchKeys.all, "org", orgId] as const,
  detail: (orgId: string, branchId: string) => [...branchKeys.forOrg(orgId), branchId] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch all branches for an organization
 */
export function useBranches(orgId: string | undefined, options?: { includeInactive?: boolean; type?: string }) {
  return useQuery({
    queryKey: [...branchKeys.forOrg(orgId || ""), options],
    queryFn: async (): Promise<{ ok: boolean; branches: Branch[] }> => {
      if (!orgId) return { ok: false, branches: [] };
      
      const params = new URLSearchParams();
      if (options?.includeInactive) params.set("includeInactive", "true");
      if (options?.type) params.set("type", options.type);
      
      const url = `/api/organizations/${orgId}/branches${params.toString() ? `?${params}` : ""}`;
      const res = await fetch(url);
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch branches");
      }
      return data;
    },
    enabled: !!orgId,
    staleTime: 1000 * 60 * 2, // 2 minutes
  });
}

/**
 * Fetch a single branch details
 */
export function useBranchDetails(orgId: string | undefined, branchId: string | undefined) {
  return useQuery({
    queryKey: branchKeys.detail(orgId || "", branchId || ""),
    queryFn: async (): Promise<{ ok: boolean; branch: Branch }> => {
      if (!orgId || !branchId) throw new Error("Missing orgId or branchId");
      
      const res = await fetch(`/api/organizations/${orgId}/branches/${branchId}`);
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch branch");
      }
      return data;
    },
    enabled: !!orgId && !!branchId,
  });
}

/**
 * Create a new branch
 */
export function useCreateBranch(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateBranchInput) => {
      const res = await fetch(`/api/organizations/${orgId}/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create branch");
      }
      return data;
    },
    onSuccess: async () => {
      // Use exact: false to invalidate all queries that start with this key prefix
      // This ensures queries with different options (e.g., { includeInactive: true }) are also invalidated
      // Use refetchType: 'all' to ensure immediate UI update
      await queryClient.invalidateQueries({
        queryKey: branchKeys.forOrg(orgId),
        exact: false,
        refetchType: "all",
      });
      // Invalidate organization query to update hasCreatedBranches flag
      await queryClient.invalidateQueries({
        queryKey: organizationKeys.detail(orgId),
        refetchType: "all",
      });
      toast.success("Branch created!");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Update a branch
 */
export function useUpdateBranch(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ branchId, ...input }: UpdateBranchInput & { branchId: string }) => {
      const res = await fetch(`/api/organizations/${orgId}/branches/${branchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update branch");
      }
      return data;
    },
    onSuccess: async (_, variables) => {
      // Use exact: false to invalidate all queries that start with this key prefix
      // Use refetchType: 'all' to ensure all matching queries (active and inactive) are refetched immediately
      // This is critical for hierarchy changes (parentBranchId updates) to reflect in the UI
      await queryClient.invalidateQueries({
        queryKey: branchKeys.forOrg(orgId),
        exact: false,
        refetchType: "all",
      });
      await queryClient.invalidateQueries({
        queryKey: branchKeys.detail(orgId, variables.branchId),
        refetchType: "all",
      });
      toast.success("Branch updated!");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Delete a branch
 */
export function useDeleteBranch(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (branchId: string) => {
      const res = await fetch(`/api/organizations/${orgId}/branches/${branchId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete branch");
      }
      return data;
    },
    onSuccess: async () => {
      // Use exact: false to invalidate all queries that start with this key prefix
      // Use refetchType: 'all' to ensure immediate UI update
      await queryClient.invalidateQueries({
        queryKey: branchKeys.forOrg(orgId),
        exact: false,
        refetchType: "all",
      });
      toast.success("Branch deleted!");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Reorder branches (batch position update)
 */
export function useReorderBranches(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (branchPositions: { branchId: string; position: number }[]) => {
      const res = await fetch(`/api/organizations/${orgId}/branches/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branches: branchPositions }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to reorder branches");
      }
      return data;
    },
    onSuccess: async () => {
      // Use exact: false to invalidate all queries that start with this key prefix
      // Use refetchType: 'all' to ensure immediate UI update
      await queryClient.invalidateQueries({
        queryKey: branchKeys.forOrg(orgId),
        exact: false,
        refetchType: "all",
      });
      toast.success("Branches reordered!");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

// ============================================================================
// Prefetch Utilities
// ============================================================================

/**
 * Prefetch branches for an organization
 * Useful for preloading data before navigation
 */
export async function prefetchBranches(
  queryClient: QueryClient,
  orgId: string,
  options?: { includeInactive?: boolean; type?: string }
) {
  await queryClient.prefetchQuery({
    queryKey: [...branchKeys.forOrg(orgId), options],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (options?.includeInactive) params.set("includeInactive", "true");
      if (options?.type) params.set("type", options.type);

      const url = `/api/organizations/${orgId}/branches${params.toString() ? `?${params}` : ""}`;
      const res = await fetch(url);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch branches");
      }
      return data;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
  });
}

/**
 * Hook to get prefetch function with access to query client
 */
export function usePrefetchBranches() {
  const queryClient = useQueryClient();

  return (orgId: string, options?: { includeInactive?: boolean; type?: string }) => {
    return prefetchBranches(queryClient, orgId, options);
  };
}

