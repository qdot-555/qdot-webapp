"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import { customerKeys } from "@/lib/hooks/useCustomers";
import { announceWorkspaceSwitch } from "@/lib/workspace-events";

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
  role?: "owner" | "admin" | "member" | "viewer" | "collaborator";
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
  /** System-generated: country + 13 digits (e.g. "IN4821773091526"). */
  organizationCode: string;
  countryCode?: string;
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
  email: string | null;
  displayName?: string | null;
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

/** Root of every billing query (billingKeys.all in components/billing/hooks). */
const BILLING_QUERY_ROOT = ["billing"] as const;

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch all workspaces the user has access to
 */
export function useWorkspaces() {
  return useQuery({
    queryKey: workspaceKeys.list(),
    queryFn: (): Promise<WorkspacesResponse> =>
      apiClient.get(API.WORKSPACES, API_ERRORS.WORKSPACES_LOAD),
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

/**
 * Switch to a different workspace
 */
export function useSwitchWorkspace() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (workspaceId: string) =>
      apiClient.post(API.WORKSPACE_SWITCH(workspaceId), undefined, API_ERRORS.WORKSPACE_SWITCH),
    onSuccess: async () => {
      // Org-scoped settings (team, customers, branches, etc.) must not keep the
      // previous organization's cached responses after a switch.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
        queryClient.invalidateQueries({ queryKey: organizationKeys.all }),
        queryClient.invalidateQueries({ queryKey: customerKeys.all }),
      ]);
      // Billing data belongs to one organization: drop what the old workspace
      // loaded so nothing from it shows, or saves, in the new one. Reset rather
      // than invalidate, so screens show loading instead of the old org's data.
      queryClient.resetQueries({ queryKey: BILLING_QUERY_ROOT });
      // Stores outside react-query (the catalogue) reload on this.
      announceWorkspaceSwitch();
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
    queryFn: (): Promise<{ ok: boolean; organization: Organization } | null> =>
      orgId ? apiClient.get(API.ORGANIZATION(orgId), API_ERRORS.ORG_LOAD) : Promise.resolve(null),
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
    queryFn: async (): Promise<{
      ok: boolean;
      members: OrganizationMember[];
      currentUserRole: "owner" | "admin" | "member" | "viewer";
    }> => {
      if (!orgId) return { ok: false, members: [], currentUserRole: "member" };
      const params = includeBranches ? "?includeBranches=true" : "";
      return apiClient.get(
        `${API.ORG_MEMBERS(orgId)}${params}`,
        API_ERRORS.MEMBERS_LOAD
      );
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
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      apiClient.patch(API.ORG_MEMBER(orgId, memberId), { role }),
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
  /** ISO 3166-1 alpha-2; the organization code is generated from it by the server. */
  countryCode: string;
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
      // Collaborator invitations waiting for an organization are connected on create.
      queryClient.invalidateQueries({ queryKey: ["invitations"] });
      toast.success("Organization created! You've been switched to the new workspace.");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

