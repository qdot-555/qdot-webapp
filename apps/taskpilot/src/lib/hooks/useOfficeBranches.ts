/**
 * Hook for managing office-type branches (used in Company Profile)
 * This is a specialized wrapper around the branches API that filters for type='office'
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// ============================================================================
// Types
// ============================================================================

export interface OfficeContact {
  address?: string;
  phone?: string;
  email?: string;
}

export interface Office {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  description: string | null;
  contact: OfficeContact;
  position: number;
  isActive: boolean;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
}

export interface CreateOfficeInput {
  name: string;
  description?: string;
  contact?: OfficeContact;
}

export interface UpdateOfficeInput {
  name?: string;
  description?: string | null;
  contact?: OfficeContact | null;
  isActive?: boolean;
}

// ============================================================================
// Query Keys
// ============================================================================

const officeKeys = {
  all: ["offices"] as const,
  lists: () => [...officeKeys.all, "list"] as const,
  list: (orgId: string) => [...officeKeys.lists(), orgId] as const,
  details: () => [...officeKeys.all, "detail"] as const,
  detail: (orgId: string, officeId: string) =>
    [...officeKeys.details(), orgId, officeId] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch all offices for an organization
 */
export function useOfficeBranches(orgId: string) {
  return useQuery({
    queryKey: officeKeys.list(orgId),
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/offices`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to fetch offices");
      }
      const data = await res.json();
      return data.offices as Office[];
    },
    enabled: !!orgId,
  });
}

/**
 * Fetch a specific office
 */
export function useOffice(orgId: string, officeId: string) {
  return useQuery({
    queryKey: officeKeys.detail(orgId, officeId),
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/offices/${officeId}`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to fetch office");
      }
      const data = await res.json();
      return data.office as Office;
    },
    enabled: !!orgId && !!officeId,
  });
}

/**
 * Create a new office
 */
export function useCreateOffice(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateOfficeInput) => {
      const res = await fetch(`/api/organizations/${orgId}/offices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to create office");
      }

      const data = await res.json();
      return data.office as Office;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: officeKeys.list(orgId) });
      // Also invalidate the general branches query since offices are branches
      queryClient.invalidateQueries({ queryKey: ["branches", orgId] });
      toast.success("Office created successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to create office");
    },
  });
}

/**
 * Update an office
 */
export function useUpdateOffice(orgId: string, officeId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateOfficeInput) => {
      const res = await fetch(`/api/organizations/${orgId}/offices/${officeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to update office");
      }

      const data = await res.json();
      return data.office as Office;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: officeKeys.list(orgId) });
      queryClient.invalidateQueries({ queryKey: officeKeys.detail(orgId, officeId) });
      queryClient.invalidateQueries({ queryKey: ["branches", orgId] });
      toast.success("Office updated successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to update office");
    },
  });
}

/**
 * Delete an office
 */
export function useDeleteOffice(orgId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (officeId: string) => {
      const res = await fetch(`/api/organizations/${orgId}/offices/${officeId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to delete office");
      }

      return officeId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: officeKeys.list(orgId) });
      queryClient.invalidateQueries({ queryKey: ["branches", orgId] });
      toast.success("Office deleted successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to delete office");
    },
  });
}

