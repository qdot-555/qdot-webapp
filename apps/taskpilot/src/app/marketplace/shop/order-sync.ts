"use client";

/**
 * The seller's copy of an order, kept in the database so billing can raise one
 * invoice from it. The order id comes from the shop, so saving the same order
 * again returns the copy already kept.
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { useAppMutation } from "@/lib/hooks/useAppMutation";
import type { Order } from "./orders";

export interface ServerOrder {
  id: string;
  status: string;
  billingDocumentId: string | null;
}

const orderKey = (id: string) => ["marketplace", "order", id] as const;

export function saveOrder(order: Order) {
  return apiClient.post<{ order: ServerOrder }>(
    API.MARKETPLACE_ORDERS,
    {
      id: order.id,
      placedAt: order.placedAt,
      lines: order.lines,
      totals: order.totals,
      address: order.address,
      payment: order.payment,
    },
    "Could not save the order"
  );
}

/** Mark the kept copy cancelled. An order never saved has nothing to update. */
export async function cancelSavedOrder(id: string, reason: string) {
  try {
    await apiClient.patch(API.MARKETPLACE_ORDER(id), { cancelReason: reason }, "Could not cancel the order");
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
}

/** The kept copy, or null when this order was never saved. */
export function useSavedOrder(id: string) {
  return useQuery({
    queryKey: orderKey(id),
    queryFn: async () => {
      try {
        const res = await apiClient.get<{ order: ServerOrder }>(API.MARKETPLACE_ORDER(id), "Could not load the order");
        return res.order;
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    retry: false,
  });
}

/** Save the order if it is not kept yet, then open its one draft invoice. */
export function useCreateOrderInvoice() {
  const queryClient = useQueryClient();
  return useAppMutation({
    mutationFn: async (order: Order) => {
      await saveOrder(order);
      return apiClient.post<{ id: string; created: boolean }>(
        API.MARKETPLACE_ORDER_INVOICE(order.id),
        undefined,
        "Could not create the invoice"
      );
    },
    onSuccess: (_res, order) => {
      void queryClient.invalidateQueries({ queryKey: orderKey(order.id) });
      // The new draft belongs in billing's lists and dashboard too.
      void queryClient.invalidateQueries({ queryKey: ["billing"] });
    },
  });
}
