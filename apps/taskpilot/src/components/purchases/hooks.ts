"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import type { PurchaseBill, PurchaseBillSummary } from "@/lib/purchases/types";

export interface PurchaseRegistration {
  gstin: string;
  stateCode: string | null;
  label: string;
}

export interface PurchaseListResponse {
  bills: PurchaseBillSummary[];
  counts: Record<"all" | "unpaid" | "paid" | "draft" | "cancelled", number>;
  totals: { total: string; due: string; itc: string };
  registrations: PurchaseRegistration[];
  companyStateCode: string | null;
  canEdit: boolean;
}

export const purchaseKeys = {
  all: ["billing", "purchases"] as const,
  list: (q: Record<string, string>) => ["billing", "purchases", "list", q] as const,
  one: (id: string) => ["billing", "purchases", "one", id] as const,
};

export function usePurchases(q: Record<string, string>, enabled = true) {
  return useQuery({
    queryKey: purchaseKeys.list(q),
    queryFn: () => apiClient.get<PurchaseListResponse>(API.BILLING_PURCHASES(q), "Could not load purchases"),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function usePurchase(id: string | null) {
  return useQuery({
    queryKey: purchaseKeys.one(id ?? ""),
    queryFn: () => apiClient.get<{ bill: PurchaseBill; canEdit: boolean }>(API.BILLING_PURCHASE(id!), "Could not load the bill"),
    enabled: !!id,
  });
}

export interface VendorOption {
  id: string;
  name: string;
  gstin: string | null;
  address: string | null;
  phoneNumber: string | null;
  isActive: boolean;
}

export function useVendors() {
  return useQuery({
    queryKey: ["vendors", "all"],
    queryFn: () => apiClient.get<{ vendors: VendorOption[] }>("/api/vendors", "Could not load suppliers"),
    staleTime: 60_000,
  });
}
