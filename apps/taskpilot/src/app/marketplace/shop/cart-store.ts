"use client";

/**
 * localStorage-backed cart, read through `useSyncExternalStore` so the snapshot
 * stays referentially stable and hydration matches the server render — the same
 * approach the item catalogue uses, for the same reasons.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

const STORAGE_KEY = "taskpilot:marketplace:cart:v1";

/** Item id → quantity. Ids that are no longer in the catalogue are ignored. */
export type CartLines = Record<string, number>;

const EMPTY: CartLines = {};
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cachedLines: CartLines = EMPTY;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Keeps a second tab in step, since both read the same storage key.
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Drops anything that is not a positive whole quantity. */
function parseLines(raw: string): CartLines {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return EMPTY;
  }
  const lines: CartLines = {};
  for (const [id, quantity] of Object.entries(parsed as Record<string, unknown>)) {
    const n = Number(quantity);
    if (Number.isInteger(n) && n > 0) lines[id] = n;
  }
  return lines;
}

function getSnapshot(): CartLines {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cachedRaw) return cachedLines;
  cachedRaw = raw;
  if (!raw) {
    cachedLines = EMPTY;
    return cachedLines;
  }
  try {
    cachedLines = parseLines(raw);
  } catch {
    cachedLines = EMPTY;
  }
  return cachedLines;
}

function getServerSnapshot(): CartLines {
  return EMPTY;
}

/** What is in the cart right now. */
export function useCart(): CartLines {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function write(lines: CartLines) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    toast.error("Could not save the cart");
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

/** Set a quantity; anything at or below zero leaves the cart. */
export function setQuantity(itemId: string, quantity: number) {
  const lines = { ...getSnapshot() };
  if (quantity > 0) {
    lines[itemId] = Math.floor(quantity);
  } else {
    delete lines[itemId];
  }
  return write(lines);
}

export function clearCart() {
  return write({});
}

/** A whole cart put back as it was, for undoing a clear. */
export function replaceCart(lines: CartLines) {
  return write({ ...lines });
}
