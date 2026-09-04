/**
 * Hook for managing customer records
 * Provides CRUD operations for customer management
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CustomerData, CreateCustomerInput, UpdateCustomerInput } from "@/lib/validations";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";

// ============================================================================
// Query Keys
// ============================================================================

export type CustomerLinkedTask = {
  id: string;
  title: string;
  boardId: string;
  boardName: string;
  columnName: string;
  dueDate?: string | null;
  updatedAt?: string;
};

export const customerKeys = {
  all: ["customers"] as const,
  lists: () => [...customerKeys.all, "list"] as const,
  list: (orgId: string, filters?: { search?: string; isActive?: boolean; status?: "removed" }) =>
    [...customerKeys.lists(), orgId, filters] as const,
  details: () => [...customerKeys.all, "detail"] as const,
  detail: (customerId: string) => [...customerKeys.details(), customerId] as const,
  tasks: (customerId: string) => [...customerKeys.detail(customerId), "tasks"] as const,
};

// ============================================================================
// Hooks
// ============================================================================

/**
 * Fetch all customers for the current workspace
 */
export function useCustomers(options?: {
  search?: string;
  isActive?: boolean;
  status?: "removed";
  enabled?: boolean;
}) {
  const { enabled, ...filters } = options ?? {};
  return useQuery({
    queryKey: customerKeys.list("current", filters),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (options?.search) params.set("search", options.search);
      if (options?.isActive !== undefined) params.set("isActive", String(options.isActive));
      if (options?.status) params.set("status", options.status);
      const qs = params.toString();
      const data = await apiClient.get<{ customers: CustomerData[] }>(
        `${API.CUSTOMERS}${qs ? `?${qs}` : ""}`,
        API_ERRORS.CUSTOMERS_LOAD
      );
      return data.customers;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
    enabled: enabled !== false,
  });
}

/**
 * Fetch a specific customer by ID
 */
export function useCustomer(customerId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: customerKeys.detail(customerId),
    queryFn: async () => {
      const data = await apiClient.get<{ customer: CustomerData }>(
        API.CUSTOMER(customerId),
        API_ERRORS.CUSTOMERS_LOAD
      );
      return data.customer;
    },
    enabled: !!customerId && options?.enabled !== false,
  });
}

/**
 * Fetch recent tasks linked to a customer
 */
export function useCustomerTasks(
  customerId: string,
  options?: { enabled?: boolean; limit?: number; open?: boolean }
) {
  const limit = options?.limit ?? (options?.open ? 100 : 10);
  return useQuery({
    queryKey: [...customerKeys.tasks(customerId), { limit, open: options?.open }] as const,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("limit", String(limit));
      if (options?.open) params.set("open", "true");
      const data = await apiClient.get<{ tasks: CustomerLinkedTask[]; truncated?: boolean }>(
        `${API.CUSTOMER_TASKS(customerId)}?${params.toString()}`,
        API_ERRORS.CUSTOMERS_LOAD
      );
      return { tasks: data.tasks, truncated: data.truncated ?? false };
    },
    enabled: !!customerId && options?.enabled !== false,
    staleTime: 1000 * 60,
  });
}

/**
 * Create a new customer
 */
export function useCreateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateCustomerInput) => {
      const data = await apiClient.post<{ customer: CustomerData }>(
        API.CUSTOMERS,
        input,
        API_ERRORS.CUSTOMER_CREATE
      );
      return data.customer;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
      toast.success("Customer created successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to create customer");
    },
  });
}

/**
 * Update an existing customer
 */
export function useUpdateCustomer(customerId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateCustomerInput) => {
      const data = await apiClient.patch<{ customer: CustomerData }>(
        API.CUSTOMER(customerId),
        input,
        API_ERRORS.CUSTOMER_UPDATE
      );
      return data.customer;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
      queryClient.invalidateQueries({ queryKey: customerKeys.detail(customerId) });
      toast.success("Customer updated successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to update customer");
    },
  });
}

/**
 * Delete a customer
 */
export function useDeleteCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(API.CUSTOMER(id), API_ERRORS.CUSTOMER_DELETE);
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
      toast.success("Customer removed from the account");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to remove customer");
    },
  });
}

/**
 * Restore a soft-removed customer
 */
export function useRestoreCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const data = await apiClient.post<{ customer: CustomerData }>(
        API.CUSTOMER_RESTORE(id),
        {},
        API_ERRORS.CUSTOMER_RESTORE
      );
      return data.customer;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: customerKeys.lists() });
      toast.success("Customer restored");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to restore customer");
    },
  });
}

