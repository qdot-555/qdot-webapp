"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// ============================================================================
// Types
// ============================================================================

export interface MemberBranchAssignment {
  id: string;
  branchId: string;
  branchName: string;
  branchType: "department" | "office" | "team" | "custom";
  branchSlug: string;
  role: "branch_admin" | "branch_member";
  isPrimary: boolean;
  assignedAt: string;
}

export interface AddBranchInput {
  branchId: string;
  role?: "branch_admin" | "branch_member";
  isPrimary?: boolean;
}

export interface UpdateBranchesInput {
  branchId: string;
  role: "branch_admin" | "branch_member";
  isPrimary: boolean;
}

// ============================================================================
// Query Keys
// ============================================================================

export const memberBranchKeys = {
  all: ["memberBranches"] as const,
  forMember: (orgId: string, memberId: string) => 
    [...memberBranchKeys.all, "org", orgId, "member", memberId] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch all branch assignments for a member
 */
export function useMemberBranches(
  orgId: string | undefined,
  memberId: string | undefined,
  options?: { enabled?: boolean }
) {
  const extraEnabled = options?.enabled ?? true;
  return useQuery({
    queryKey: memberBranchKeys.forMember(orgId || "", memberId || ""),
    queryFn: async (): Promise<{ ok: boolean; branches: MemberBranchAssignment[] }> => {
      if (!orgId || !memberId) return { ok: false, branches: [] };

      const res = await fetch(`/api/organizations/${orgId}/members/${memberId}/branches`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch member branches");
      }
      return data;
    },
    enabled: !!orgId && !!memberId && extraEnabled,
    staleTime: 1000 * 60, // 1 minute
  });
}

/**
 * Add branch assignments to a member
 */
export function useAddMemberBranches(orgId: string, memberId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (branches: AddBranchInput[]) => {
      const res = await fetch(`/api/organizations/${orgId}/members/${memberId}/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branches }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to add branches");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberBranchKeys.forMember(orgId, memberId) });
      toast.success("Branch assignments added");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Replace all branch assignments for a member
 */
export function useUpdateMemberBranches(orgId: string, memberId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (branches: UpdateBranchesInput[]) => {
      const res = await fetch(`/api/organizations/${orgId}/members/${memberId}/branches`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branches }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update branches");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberBranchKeys.forMember(orgId, memberId) });
      toast.success("Branch assignments updated");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Remove branch assignment(s) from a member
 */
export function useRemoveMemberBranches(orgId: string, memberId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (branchIds: string | string[]) => {
      const ids = Array.isArray(branchIds) ? branchIds.join(",") : branchIds;
      const res = await fetch(
        `/api/organizations/${orgId}/members/${memberId}/branches?branchId=${ids}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to remove branches");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: memberBranchKeys.forMember(orgId, memberId) });
      toast.success("Branch assignment removed");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

// ============================================================================
// Bulk Operations Types
// ============================================================================

export type BulkAssignInput = {
  action: "assign";
  memberIds: string[];
  branchId: string;
  role?: "branch_admin" | "branch_member";
};

export type BulkUnassignInput = {
  action: "unassign";
  memberIds: string[];
  branchId: string;
};

export type BulkUpdateRoleInput = {
  action: "update_role";
  memberIds: string[];
  branchId: string;
  role: "branch_admin" | "branch_member";
};

export type BulkTransferInput = {
  action: "transfer";
  memberIds: string[];
  fromBranchId: string;
  toBranchId: string;
  role?: "branch_admin" | "branch_member";
};

export type BulkOperationInput =
  | BulkAssignInput
  | BulkUnassignInput
  | BulkUpdateRoleInput
  | BulkTransferInput;

export interface BulkOperationResult {
  ok: boolean;
  affected: number;
  skipped: number;
  requested: number;
  invalidMembers: number;
}

// ============================================================================
// Bulk Operations Hook
// ============================================================================

/**
 * Perform bulk operations on member-branch assignments
 */
export function useBulkBranchOperations(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: BulkOperationInput): Promise<BulkOperationResult> => {
      const res = await fetch(`/api/organizations/${orgId}/members/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Bulk operation failed");
      }
      return data;
    },
    onSuccess: (result, input) => {
      // Invalidate all member queries to refresh branch data
      queryClient.invalidateQueries({ queryKey: memberBranchKeys.all });
      // Also invalidate organization members query
      queryClient.invalidateQueries({ queryKey: ["organizations", orgId, "members"] });

      const actionLabels: Record<string, string> = {
        assign: "assigned to branch",
        unassign: "removed from branch",
        update_role: "role updated",
        transfer: "transferred between branches",
      };

      toast.success(
        `${result.affected} member${result.affected !== 1 ? "s" : ""} ${actionLabels[input.action]}` +
          (result.skipped > 0 ? ` (${result.skipped} skipped)` : "")
      );
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

