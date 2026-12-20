/**
 * Hook for managing organization credentials
 * Provides CRUD operations for credential management with encryption support
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// ============================================================================
// Types
// ============================================================================

export interface CredentialTypeColumn {
  id: string;
  typeId: string;
  columnName: string;
  columnKey: string;
  columnType: string;
  position: number;
  isPasswordColumn: boolean;
}

export interface CredentialType {
  id: string;
  name: string;
  slug: string;
  position: number;
  siteUrl: string | null;
  columns: CredentialTypeColumn[];
}

export interface CredentialCustomerSummary {
  id: string;
  customerName: string;
  companyName: string | null;
  gstin: string | null;
  email: string | null;
  phoneNumber: string | null;
}

export interface CredentialEntry {
  id: string;
  orgId: string;
  customerId: string;
  customer?: CredentialCustomerSummary | null;
  credentialTypeId?: string | null;
  serialNumber: number;
  companyName: string;
  userIdValue: string | null;
  password: string | null; // Masked or decrypted
  hasPassword: boolean;
  applicationRefNo: string | null;
  fssLicenseNo: string | null;
  phoneNumber: string | null;
  mailId: string | null;
  notes: string | null;
  customValues: Record<string, string | null>;
  createdAt: string;
  updatedAt: string;
}

export interface CustomColumn {
  id: string;
  orgId: string;
  columnName: string;
  columnType: "text" | "number" | "date" | "url" | "email" | "boolean" | "password";
  position: number;
  isRequired: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCredentialInput {
  orgId: string;
  customerId: string;
  credentialTypeId?: string | null;
  companyName: string;
  userIdValue?: string | null;
  password?: string | null;
  applicationRefNo?: string | null;
  fssLicenseNo?: string | null;
  phoneNumber?: string | null;
  mailId?: string | null;
  notes?: string | null;
  customValues?: Record<string, string | null>;
}

export interface UpdateCredentialInput {
  customerId?: string;
  companyName?: string;
  userIdValue?: string | null;
  password?: string | null;
  applicationRefNo?: string | null;
  fssLicenseNo?: string | null;
  phoneNumber?: string | null;
  mailId?: string | null;
  notes?: string | null;
  customValues?: Record<string, string | null>;
}

export interface CreateColumnInput {
  orgId: string;
  columnName: string;
  columnType?: "text" | "number" | "date" | "url" | "email" | "boolean" | "password";
  isRequired?: boolean;
}

export interface UpdateColumnInput {
  columnName?: string;
  columnType?: "text" | "number" | "date" | "url" | "email" | "boolean" | "password";
  isRequired?: boolean;
  position?: number;
}

export interface CreateCredentialTypeInput {
  name: string;
  slug?: string;
  columns: Array<{
    columnName: string;
    columnKey: "companyName" | "userIdValue" | "password" | "applicationRefNo" | "fssLicenseNo" | "phoneNumber" | "mailId" | "notes" | "custom";
    columnType?: "text" | "number" | "date" | "email" | "url" | "password";
    position?: number;
    isPasswordColumn?: boolean;
  }>;
}

// ============================================================================
// Query Keys
// ============================================================================

export const credentialKeys = {
  all: ["credentials"] as const,
  lists: () => [...credentialKeys.all, "list"] as const,
  list: (orgId: string, typeId?: string | null, customerId?: string | null) =>
    [...credentialKeys.lists(), orgId, typeId ?? "all", customerId ?? "all"] as const,
  types: () => [...credentialKeys.all, "types"] as const,
  details: () => [...credentialKeys.all, "detail"] as const,
  detail: (credentialId: string) => [...credentialKeys.details(), credentialId] as const,
  columns: () => [...credentialKeys.all, "columns"] as const,
  columnList: (orgId: string) => [...credentialKeys.columns(), orgId] as const,
};

// ============================================================================
// Credential Hooks
// ============================================================================

/**
 * Update fields on an existing credential type. Used today to set the type-level
 * default site URL (shared across all credentials of that type).
 */
export function useUpdateCredentialType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { typeId: string; siteUrl?: string | null }) => {
      const { typeId, ...body } = input;
      const res = await fetch(`/api/credentials/types/${typeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to update credential type");
      }
      return (await res.json()).type as CredentialType;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.types() });
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/**
 * Create a new credential type with columns
 */
export function useCreateCredentialType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateCredentialTypeInput) => {
      const res = await fetch("/api/credentials/types", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to create credential type");
      }
      return (await res.json()).type as CredentialType;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.types() });
      toast.success("Credential type created successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

const CREDENTIAL_REQUEST_TIMEOUT_MS = 15_000;

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function combineSignals(querySignal?: AbortSignal): AbortSignal | undefined {
  if (typeof AbortSignal === "undefined") return querySignal;
  const timeoutSignal =
    typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(CREDENTIAL_REQUEST_TIMEOUT_MS)
      : undefined;
  if (querySignal && timeoutSignal && typeof AbortSignal.any === "function") {
    return AbortSignal.any([querySignal, timeoutSignal]);
  }
  return timeoutSignal ?? querySignal;
}

/**
 * Fetch credential types with columns
 */
export function useCredentialTypes(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: credentialKeys.types(),
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/credentials/types", {
        credentials: "include",
        signal: combineSignals(signal),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        const message =
          typeof data?.error === "string" ? data.error : "Failed to fetch credential types";
        throw new Error(message);
      }
      return (data?.types ?? []) as CredentialType[];
    },
    enabled: options?.enabled !== false,
    retry: 1,
    staleTime: 1000 * 60 * 5,
  });
}

/**
 * Fetch credentials for an organization, optionally filtered by type and/or customer
 * @param typeId - specific type ID to filter, or undefined/"all" for all types
 * @param options.customerId - specific customer ID, or undefined for all
 */
export function useCredentials(
  orgId: string | null,
  typeId?: string | null,
  options?: { enabled?: boolean; customerId?: string | null }
) {
  const customerId = options?.customerId;
  return useQuery({
    queryKey: credentialKeys.list(orgId || "", typeId, customerId),
    queryFn: async ({ signal }) => {
      if (!orgId) throw new Error("Organization ID is required");
      const params = new URLSearchParams({ orgId });
      if (typeId && typeId !== "all") params.set("typeId", typeId);
      if (customerId) params.set("customerId", customerId);
      const res = await fetch(`/api/credentials?${params.toString()}`, {
        credentials: "include",
        signal: combineSignals(signal),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        const message =
          typeof data?.error === "string" ? data.error : "Failed to fetch credentials";
        throw new Error(message);
      }
      return {
        credentials: (data?.credentials ?? []) as CredentialEntry[],
        customColumns: (data?.customColumns ?? []) as CustomColumn[],
      };
    },
    enabled: options?.enabled !== false && !!orgId,
    retry: 1,
    staleTime: 1000 * 60 * 2,
  });
}

/**
 * Fetch a single credential with optional password reveal
 */
export function useCredential(credentialId: string | null, revealPassword = false) {
  return useQuery({
    queryKey: [...credentialKeys.detail(credentialId || ""), { revealPassword }],
    queryFn: async () => {
      if (!credentialId) throw new Error("Credential ID is required");
      const url = `/api/credentials/${credentialId}${revealPassword ? "?revealPassword=true" : ""}`;
      const res = await fetch(url);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to fetch credential");
      }
      const data = await res.json();
      return data.credential as CredentialEntry;
    },
    enabled: !!credentialId,
  });
}

/**
 * Create a new credential
 */
export function useCreateCredential() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateCredentialInput) => {
      const res = await fetch("/api/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to create credential");
      }
      return (await res.json()).credential as CredentialEntry;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.lists() });
      toast.success("Credential created successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/**
 * Update an existing credential
 */
export function useUpdateCredential(credentialId: string, orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateCredentialInput) => {
      const res = await fetch(`/api/credentials/${credentialId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to update credential");
      }
      return (await res.json()).credential as CredentialEntry;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.lists() });
      queryClient.invalidateQueries({ queryKey: credentialKeys.detail(credentialId) });
      toast.success("Credential updated successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/**
 * Delete a credential
 */
export function useDeleteCredential(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentialId: string) => {
      const res = await fetch(`/api/credentials/${credentialId}`, { method: "DELETE" });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to delete credential");
      }
      return credentialId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.lists() });
      toast.success("Credential deleted successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/**
 * Reveal password for a credential (one-time fetch)
 */
export function useRevealPassword() {
  return useMutation({
    mutationFn: async (credentialId: string) => {
      const res = await fetch(`/api/credentials/${credentialId}?revealPassword=true`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to reveal password");
      }
      const data = await res.json();
      return data.credential.password as string | null;
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

// ============================================================================
// Custom Column Hooks
// ============================================================================

/**
 * Fetch custom columns for an organization
 */
export function useCredentialColumns(orgId: string | null) {
  return useQuery({
    queryKey: credentialKeys.columnList(orgId || ""),
    queryFn: async () => {
      if (!orgId) throw new Error("Organization ID is required");
      const res = await fetch(`/api/credentials/columns?orgId=${orgId}`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to fetch columns");
      }
      return (await res.json()).columns as CustomColumn[];
    },
    enabled: !!orgId,
  });
}

/**
 * Create a new custom column
 */
export function useCreateColumn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateColumnInput) => {
      const res = await fetch("/api/credentials/columns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to create column");
      }
      return (await res.json()).column as CustomColumn;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.columnList(variables.orgId) });
      queryClient.invalidateQueries({ queryKey: credentialKeys.list(variables.orgId) });
      toast.success("Column created successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/**
 * Update a custom column
 */
export function useUpdateColumn(columnId: string, orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateColumnInput) => {
      const res = await fetch(`/api/credentials/columns/${columnId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to update column");
      }
      return (await res.json()).column as CustomColumn;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.columnList(orgId) });
      toast.success("Column updated successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

/**
 * Delete a custom column
 */
export function useDeleteColumn(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (columnId: string) => {
      const res = await fetch(`/api/credentials/columns/${columnId}`, { method: "DELETE" });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to delete column");
      }
      return columnId;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: credentialKeys.columnList(orgId) });
      queryClient.invalidateQueries({ queryKey: credentialKeys.list(orgId) });
      toast.success("Column deleted successfully");
    },
    onError: (error: Error) => toast.error(error.message),
  });
}

