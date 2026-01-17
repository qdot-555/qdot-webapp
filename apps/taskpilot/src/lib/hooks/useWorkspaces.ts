"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// ============================================================================
// Types
// ============================================================================

/**
 * Organization statistics (only available for owner/admin users)
 * These counts are displayed in the WorkspaceSwitcher for organizations
 * where the user has sufficient permissions.
 */
export interface OrganizationStats {
  /** Number of active members in the organization */
  memberCount: number;
  /** Number of active branches (departments, offices, teams) */
  branchCount: number;
  /** Number of boards in the organization */
  boardCount: number;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  type: "personal" | "organization";
  orgId?: string;
  /** Organization identifier for deep links (e.g., "xK9mN2pQ") */
  orgIdentifier?: string;
  /** Deep link URL for the organization (e.g., "/org/xK9mN2pQ") */
  deepLink?: string;
  role?: "owner" | "admin" | "member" | "viewer";
  /** Organization statistics - only present for org workspaces where user is owner/admin */
  stats?: OrganizationStats;
  createdAt: string;
}

export interface WorkspacesResponse {
  ok: boolean;
  workspaces: Workspace[];
  activeWorkspaceId?: string;
}

export interface Organization {
  id: string;
  name: string;
  organizationCode: string;
  /** Unique identifier for deep links (e.g., "xK9mN2pQ") */
  orgIdentifier?: string;
  /** Deep link URL for the organization (e.g., "/org/xK9mN2pQ") */
  deepLink?: string;
  slug: string;
  description?: string;
  logoUrl?: string;
  ownerUserId?: string;
  setupComplete?: boolean;
  onboardingStep?: string | null;
  setupCompletedAt?: string | null;
  hasInvitedMembers?: boolean;
  hasCreatedBranches?: boolean;
  hasCompletedProfile?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface OrganizationMember {
  id: string;
  userId: string;
  email: string;
  displayName?: string;
  role: "owner" | "admin" | "member" | "viewer";
  joinedAt: string;
}

// ============================================================================
// Query Keys
// ============================================================================

export const workspaceKeys = {
  all: ["workspaces"] as const,
  list: () => [...workspaceKeys.all, "list"] as const,
  active: () => [...workspaceKeys.all, "active"] as const,
  detail: (id: string) => [...workspaceKeys.all, "detail", id] as const,
};

export const organizationKeys = {
  all: ["organizations"] as const,
  list: () => [...organizationKeys.all, "list"] as const,
  detail: (id: string) => [...organizationKeys.all, "detail", id] as const,
  members: (id: string) => [...organizationKeys.all, "members", id] as const,
  invitations: (id: string) => [...organizationKeys.all, "invitations", id] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch all workspaces the user has access to
 */
export function useWorkspaces() {
  return useQuery({
    queryKey: workspaceKeys.list(),
    queryFn: async (): Promise<WorkspacesResponse> => {
      const res = await fetch("/api/workspaces");
      if (!res.ok) throw new Error("Failed to fetch workspaces");
      return res.json();
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

/**
 * Switch to a different workspace
 */
export function useSwitchWorkspace() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (workspaceId: string) => {
      const res = await fetch(`/api/workspaces/${workspaceId}/switch`, {
        method: "POST",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to switch workspace");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
      toast.success("Workspace switched");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Fetch organization details
 */
export function useOrganization(orgId: string | undefined) {
  return useQuery({
    queryKey: organizationKeys.detail(orgId || ""),
    queryFn: async () => {
      if (!orgId) return null;
      const res = await fetch(`/api/organizations/${orgId}`);
      if (!res.ok) throw new Error("Failed to fetch organization");
      return res.json();
    },
    enabled: !!orgId,
    staleTime: 1000 * 60 * 5,
  });
}

export interface MemberBranchInfo {
  branchId: string;
  branchName: string;
  branchType: string;
  branchSlug: string;
  role: string;
  isPrimary: boolean;
}

export interface OrganizationMemberWithBranches extends OrganizationMember {
  branches?: MemberBranchInfo[];
}

interface UseOrganizationMembersOptions {
  includeBranches?: boolean;
}

/**
 * Fetch organization members
 */
export function useOrganizationMembers(
  orgId: string | undefined,
  options?: UseOrganizationMembersOptions
) {
  const includeBranches = options?.includeBranches ?? false;

  return useQuery({
    queryKey: [...organizationKeys.members(orgId || ""), { includeBranches }],
    queryFn: async () => {
      if (!orgId) return { ok: false, members: [], currentUserRole: "member" };
      const params = new URLSearchParams();
      if (includeBranches) params.set("includeBranches", "true");
      const url = `/api/organizations/${orgId}/members${params.toString() ? `?${params}` : ""}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to fetch members");
      return res.json();
    },
    enabled: !!orgId,
    staleTime: 1000 * 60 * 2,
  });
}

/**
 * Update organization member role
 */
export function useUpdateMemberRole(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ memberId, role }: { memberId: string; role: string }) => {
      const res = await fetch(`/api/organizations/${orgId}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update role");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: organizationKeys.members(orgId) });
      toast.success("Role updated");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Remove organization member
 */
export function useRemoveMember(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (memberId: string) => {
      const res = await fetch(`/api/organizations/${orgId}/members/${memberId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to remove member");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: organizationKeys.members(orgId) });
      toast.success("Member removed");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

// ============================================================================
// Organization Creation
// ============================================================================

export interface CreateOrganizationInput {
  name: string;
  organizationCode: string;
  slug?: string;
  description?: string;
  logoUrl?: string;
}

/**
 * Create a new organization
 */
export function useCreateOrganization() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateOrganizationInput) => {
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create organization");
      }
      return data;
    },
    onSuccess: () => {
      // Invalidate workspaces to reflect the new org workspace
      queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
      queryClient.invalidateQueries({ queryKey: organizationKeys.all });
      toast.success("Organization created! You've been switched to the new workspace.");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

