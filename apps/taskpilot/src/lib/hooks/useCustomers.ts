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
  dueDate: string | null;
  updatedAt: string;
};

export const customerKeys = {
  all: ["customers"] as const,
  lists: () => [...customerKeys.all, "list"] as const,
  list: (orgId: string, filters?: { search?: string; isActive?: boolean }) =>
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
export function useCustomers(options?: { search?: string; isActive?: boolean; enabled?: boolean }) {
  return useQuery({
    queryKey: customerKeys.list("current", options),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (options?.search) params.set("search", options.search);
      if (options?.isActive !== undefined) params.set("isActive", String(options.isActive));
      const qs = params.toString();
      const data = await apiClient.get<{ customers: CustomerData[] }>(
        `${API.CUSTOMERS}${qs ? `?${qs}` : ""}`,
        API_ERRORS.CUSTOMERS_LOAD
      );
      return data.customers;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
    enabled: options?.enabled !== false,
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
export function useCustomerTasks(customerId: string, options?: { enabled?: boolean; limit?: number }) {
  const limit = options?.limit ?? 10;
  return useQuery({
    queryKey: [...customerKeys.tasks(customerId), limit] as const,
    queryFn: async () => {
      const data = await apiClient.get<{ tasks: CustomerLinkedTask[] }>(
        `${API.CUSTOMER_TASKS(customerId)}?limit=${limit}`,
        API_ERRORS.CUSTOMERS_LOAD
      );
      return data.tasks;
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
      toast.success("Customer deleted successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to delete customer");
    },
  });
}

