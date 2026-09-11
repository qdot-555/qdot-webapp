"use client";

/**
 * The delivery location the buyer set in the bar.
 *
 * Kept beside the saved addresses rather than inside one: it is set before there
 * is an address to speak of, and it survives choosing a different address later.
 */

import { createValueStore } from "@/lib/marketplace/local-value-store";
import { parseLocation, type DeliveryLocation } from "./delivery-location";

const store = createValueStore<DeliveryLocation | null>(
  "taskpilot:marketplace:delivery-location:v1",
  null,
  parseLocation,
  "Could not save your location"
);

export const useDeliveryLocation = store.use;
export const readDeliveryLocation = store.read;

export function setDeliveryLocation(location: DeliveryLocation | null): boolean {
  return store.write(location);
}
