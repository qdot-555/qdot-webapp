"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { organizationKeys } from "./useWorkspaces";

// ============================================================================
// Types
// ============================================================================

export interface BranchAssignment {
  id: string;
  name: string;
  type?: "department" | "office" | "team" | "custom";
  role: "branch_admin" | "branch_member";
  isPrimary: boolean;
}

export interface Invitation {
  id: string;
  email: string;
  role: "admin" | "member" | "viewer";
  status: "pending" | "accepted" | "declined" | "expired" | "revoked";
  expiresAt: string;
  createdAt: string;
  invitedBy?: {
    displayName?: string;
    email: string;
  };
  organization?: {
    name: string;
    slug: string;
  };
  branches?: BranchAssignment[];
}

export interface InvitationDetails {
  ok: boolean;
  invitation: Invitation & {
    organization: {
      id: string;
      name: string;
      slug: string;
      logoUrl?: string;
      description?: string;
    };
    invitedBy?: {
      displayName?: string;
      avatarUrl?: string;
    };
    branches: BranchAssignment[];
  };
}

export interface BranchAssignmentInput {
  branchId: string;
  role?: "branch_admin" | "branch_member";
  isPrimary?: boolean;
}

export interface CreateInvitationInput {
  email: string;
  role: "admin" | "member" | "viewer";
  expirationDays?: number;
  branches?: BranchAssignmentInput[];
}

// ============================================================================
// Query Keys
// ============================================================================

export const invitationKeys = {
  all: ["invitations"] as const,
  pending: () => [...invitationKeys.all, "pending"] as const,
  detail: (token: string) => [...invitationKeys.all, "detail", token] as const,
  forOrg: (orgId: string) => [...invitationKeys.all, "org", orgId] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch pending invitations for current user
 */
export function usePendingInvitations() {
  return useQuery({
    queryKey: invitationKeys.pending(),
    queryFn: async () => {
      const res = await fetch("/api/invitations");
      if (!res.ok) throw new Error("Failed to fetch invitations");
      return res.json();
    },
    staleTime: 1000 * 60 * 2,
  });
}

/**
 * Fetch invitation details by token
 */
export function useInvitationDetails(token: string | undefined) {
  return useQuery({
    queryKey: invitationKeys.detail(token || ""),
    queryFn: async (): Promise<InvitationDetails> => {
      if (!token) throw new Error("No token provided");
      console.log(`[useInvitationDetails] Fetching invitation details for token: ${token}`);
      const res = await fetch(`/api/invitations/${token}`);
      const data = await res.json();
      console.log(`[useInvitationDetails] Response:`, { ok: res.ok, status: res.status, data });
      if (!res.ok) {
        throw new Error(data.error || "Invitation not found");
      }
      return data;
    },
    enabled: !!token,
    retry: false,
  });
}

/**
 * Fetch invitations for an organization
 */
export function useOrganizationInvitations(orgId: string | undefined) {
  return useQuery({
    queryKey: invitationKeys.forOrg(orgId || ""),
    queryFn: async () => {
      if (!orgId) return { ok: false, invitations: [] };
      const res = await fetch(`/api/organizations/${orgId}/invitations`);
      if (!res.ok) throw new Error("Failed to fetch invitations");
      return res.json();
    },
    enabled: !!orgId,
    staleTime: 1000 * 60 * 2,
  });
}

/**
 * Create a new invitation
 */
export function useCreateInvitation(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateInvitationInput) => {
      const res = await fetch(`/api/organizations/${orgId}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create invitation");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: invitationKeys.forOrg(orgId) });
      // Invalidate organization query to update hasInvitedMembers flag
      queryClient.invalidateQueries({
        queryKey: organizationKeys.detail(orgId),
        refetchType: "all",
      });
      toast.success("Invitation sent!");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

/**
 * Accept an invitation
 */
export function useAcceptInvitation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (token: string) => {
      console.log(`[useAcceptInvitation] Calling accept API for token: ${token}`);
      const res = await fetch(`/api/invitations/${token}/accept`, {
        method: "POST",
      });
      const data = await res.json();
      console.log(`[useAcceptInvitation] Response:`, { ok: res.ok, status: res.status, data });
      if (!res.ok) {
        throw new Error(data.error || "Failed to accept invitation");
      }
      return data;
    },
    onSuccess: () => {
      console.log(`[useAcceptInvitation] Success - invalidating queries`);
      queryClient.invalidateQueries({ queryKey: invitationKeys.all });
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
    },
    onError: (error: Error) => {
      console.error(`[useAcceptInvitation] Error:`, error.message);
      toast.error(error.message);
    },
  });
}

/**
 * Decline an invitation
 */
export function useDeclineInvitation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (token: string) => {
      const res = await fetch(`/api/invitations/${token}/decline`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to decline invitation");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: invitationKeys.all });
    },
  });
}

/**
 * Cancel/revoke an invitation
 */
export function useCancelInvitation(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (invitationId: string) => {
      const res = await fetch(`/api/organizations/${orgId}/invitations/${invitationId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to cancel invitation");
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: invitationKeys.forOrg(orgId) });
      queryClient.invalidateQueries({ queryKey: organizationKeys.invitations(orgId) });
      toast.success("Invitation cancelled");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

