"use client";

/**
 * Orders the buyer has placed, newest first.
 *
 * This is the buyer's own copy — what they ordered, where it is going and what
 * they agreed to pay — so the confirmation page still works on a reload and
 * "Your orders" has something to list. The seller's side of an order belongs in
 * the database, not here; see the note in `placeOrder`.
 */

import { createListStore } from "@/lib/marketplace/local-list-store";
import { generateId } from "@/app/catalogue/products-and-services/items-store";
import type { CartLine } from "./cart-math";
import type { DeliveryAddress } from "./checkout/address";
import {
  buildOrder,
  canCancel,
  orderId,
  type Order,
} from "./orders";
import type { PaymentChoice } from "./payment";

const store = createListStore<Order>(
  "taskpilot:marketplace:orders:v1",
  "Could not save this order"
);

/**
 * How many orders to keep. Storage is finite and an order carries every line it
 * was placed with, so the oldest drop off rather than the newest failing to save.
 */
const KEEP = 50;

export const useOrders = store.use;
export const readOrders = store.read;

/** One order by id, for the confirmation page. Undefined once it has aged out. */
export function useOrder(id: string): Order | undefined {
  const orders = store.use();
  return orders.find((order) => order.id === id);
}

/**
 * Freeze the cart into an order and keep it.
 *
 * Nothing is charged and nothing is sent: there is no payment gateway wired up
 * and the checkout says so. What this does is record what the buyer chose, which
 * is the part the seller needs either way.
 */
export function placeOrder(
  lines: CartLine[],
  address: DeliveryAddress,
  payment: PaymentChoice
): Order | null {
  if (lines.length === 0) return null;

  const placedAt = new Date().toISOString();
  // Four characters off a fresh id: enough to tell apart two orders on one day,
  // short enough to read out over the phone.
  const tail = generateId().replace(/[^a-zA-Z0-9]/g, "").slice(0, 4);
  const order = buildOrder(lines, address, payment, {
    id: orderId(placedAt, tail),
    placedAt,
  });

  return store.write([order, ...store.read()].slice(0, KEEP)) ? order : null;
}

/**
 * Call an order off.
 *
 * The order is kept, marked and dated rather than deleted: a buyer who cancelled
 * still wants to see that they did, and so does the seller. An order that is
 * already cancelled is left exactly as it was, so a second tap cannot rewrite the
 * time or the reason.
 */
export function cancelOrder(id: string, reason = ""): boolean {
  const orders = store.read();
  const order = orders.find((row) => row.id === id);
  if (!order || !canCancel(order)) return false;

  const cancelled: Order = {
    ...order,
    status: "cancelled",
    cancelledAt: new Date().toISOString(),
    ...(reason.trim() ? { cancelReason: reason.trim() } : {}),
  };

  return store.write(orders.map((row) => (row.id === id ? cancelled : row)));
}
