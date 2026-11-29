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

export interface InvitationOrganization {
  id?: string;
  name: string;
  slug?: string | null;
  logoUrl?: string | null;
  description?: string | null;
  orgIdentifier?: string | null;
}

export interface Invitation {
  id: string;
  email: string;
  role: "admin" | "member" | "viewer" | "collaborator";
  status: "pending" | "accepted" | "declined" | "expired" | "revoked";
  /** Present for invitee pending list and org admins so invite links can be opened/copied. */
  token?: string;
  invitationUrl?: string;
  expiresAt: string;
  createdAt: string;
  archivedAt?: string | null;
  invitedBy?: {
    displayName?: string;
    email?: string;
    avatarUrl?: string;
  };
  taskTitle?: string | null;
  taskOrgName?: string | null;
  redirectUrl?: string | null;
  workspaceId?: string | null;
  organization?: InvitationOrganization | null;
  branches?: BranchAssignment[];
  /** Collaborator invitations in the pending list: the organizations it can be accepted for. */
  collaborationOrgs?: CollaborationOrgOption[];
}

export interface InvitationViewer {
  authenticated: boolean;
  email: string | null;
  emailMatches: boolean;
  alreadyMember: boolean;
  workspaceId: string | null;
  orgIdentifier: string | null;
  /** Collaborator invitations: the viewer's organizations (except the inviter's), owned first. */
  collaborationOrgs?: CollaborationOrgOption[];
}

export interface CollaborationOrgOption {
  orgId: string;
  name: string;
  role: string;
  /** Owner/admin: accepting connects it. Otherwise it is sent there as a request. */
  canConnect: boolean;
}

export interface InvitationDetails {
  ok: boolean;
  error?: string;
  code?: string;
  invitation: Invitation & {
    organization: InvitationOrganization & { id: string; name: string };
    invitedBy?: {
      displayName?: string;
      avatarUrl?: string;
    } | null;
    branches: BranchAssignment[];
  };
  viewer?: InvitationViewer;
}

export interface PendingInvitationsResponse {
  ok: boolean;
  invitations: Invitation[];
  /** Collaborator invitations accepted before the user had an organization (connect on create). */
  awaitingOrganization?: Array<{ id: string; organizationName: string }>;
}

export interface BranchAssignmentInput {
  branchId: string;
  role?: "branch_admin" | "branch_member";
  isPrimary?: boolean;
}

export interface CreateInvitationInput {
  email: string;
  role: "admin" | "member" | "viewer" | "collaborator";
  expirationDays?: number;
  branches?: BranchAssignmentInput[];
}

export class InvitationApiError extends Error {
  code?: string;
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.name = "InvitationApiError";
    this.status = status;
    this.code = typeof data.code === "string" ? data.code : undefined;
    this.data = data;
  }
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
export function usePendingInvitations(enabled = true) {
  return useQuery({
    queryKey: invitationKeys.pending(),
    queryFn: async (): Promise<PendingInvitationsResponse> => {
      const res = await fetch("/api/invitations");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch invitations");
      return data;
    },
    enabled,
    staleTime: 1000 * 60 * 2,
    refetchOnWindowFocus: true,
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
      const res = await fetch(`/api/invitations/${token}`);
      const data = await res.json();
      // Non-pending invites return 410 with invitation payload — still useful for UI
      if (!res.ok && !data.invitation) {
        throw new InvitationApiError(
          data.error || "Invitation not found",
          res.status,
          data
        );
      }
      return data as InvitationDetails;
    },
    enabled: !!token,
    retry: false,
  });
}

/**
 * Fetch invitations for an organization
 */
export function useOrganizationInvitations(orgId: string | undefined, archived = false) {
  return useQuery({
    queryKey: [...invitationKeys.forOrg(orgId || ""), archived],
    queryFn: async () => {
      if (!orgId) return { ok: false, invitations: [], counts: { active: 0, archived: 0 } };
      const params = archived ? "?archived=true" : "";
      const res = await fetch(`/api/organizations/${orgId}/invitations${params}`);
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
    mutationFn: async (args: string | { token: string; recipientOrgId?: string }) => {
      const { token, recipientOrgId } = typeof args === "string" ? { token: args, recipientOrgId: undefined } : args;
      const res = await fetch(`/api/invitations/${token}/accept`, {
        method: "POST",
        ...(recipientOrgId
          ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipientOrgId }) }
          : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new InvitationApiError(
          data.error || "Failed to accept invitation",
          res.status,
          data
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: invitationKeys.all });
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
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
      const res = await fetch("/api/invitations/" + token + "/decline", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new InvitationApiError(
          data.error || "Failed to decline invitation",
          res.status,
          data
        );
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

export type UpdateInvitationAction = "extend" | "resend" | "archive" | "unarchive";

export interface UpdateInvitationInput {
  invitationId: string;
  action: UpdateInvitationAction;
  expirationDays?: number;
}

/**
 * Extend invitation expiry or resend an expired invitation
 */
export function useUpdateInvitation(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ invitationId, action, expirationDays }: UpdateInvitationInput) => {
      const res = await fetch(`/api/organizations/${orgId}/invitations/${invitationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, expirationDays }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update invitation");
      }
      return data;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: invitationKeys.forOrg(orgId) });
      queryClient.invalidateQueries({ queryKey: invitationKeys.all });
      toast.success(
        variables.action === "resend"
          ? "Invitation resent"
          : variables.action === "archive"
            ? "Invitation archived"
            : variables.action === "unarchive"
              ? "Invitation restored"
              : "Expiry updated"
      );
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}
