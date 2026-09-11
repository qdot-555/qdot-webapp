"use client";

/**
 * Addresses the buyer has used before.
 *
 * Kept so a second order is one tap rather than eight fields again — the same
 * reason every shop offers a saved-address list. Its own storage key, so a long
 * list of addresses cannot push the catalogue over the quota.
 */

import { createListStore } from "@/lib/marketplace/local-list-store";
import { generateId } from "@/app/catalogue/products-and-services/items-store";
import type { AddressDraft, DeliveryAddress } from "./address";

const store = createListStore<DeliveryAddress>(
  "taskpilot:marketplace:addresses:v1",
  "Could not save this address"
);

export const useAddresses = store.use;
export const readAddresses = store.read;

/**
 * Add a new address, or replace one already saved. Returns the saved address so
 * the checkout can select it straight away, or null when the write failed.
 */
export function saveAddress(
  draft: AddressDraft,
  id?: string | null
): DeliveryAddress | null {
  const rows = store.read();
  const existing = id ? rows.find((row) => row.id === id) : undefined;

  const saved: DeliveryAddress = {
    ...draft,
    id: existing?.id ?? generateId(),
    // An edit keeps its place in the list rather than jumping to the top.
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };

  const next = existing
    ? rows.map((row) => (row.id === existing.id ? saved : row))
    : [saved, ...rows];

  return store.write(next) ? saved : null;
}

export function removeAddress(id: string): boolean {
  return store.write(store.read().filter((row) => row.id !== id));
}
