"use client";

/**
 * The items a buyer saved for later, kept in this browser.
 *
 * A cart is what someone is buying now; a wishlist is what they are thinking
 * about. So it is a separate key, holding nothing but ids and the moment each was
 * saved — newest first is the order a buyer expects to find them in.
 *
 * Stored the same way the cart is, and for the same reasons: read through
 * `useSyncExternalStore` so every view of the list moves together, with a server
 * snapshot so the first paint matches, and a write that survives a refusal.
 *
 * An id whose item has since been delisted stays in storage but is filtered out
 * of the page, so nothing disappears the moment a seller edits their catalogue.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

const STORAGE_KEY = "taskpilot:marketplace:wishlist:v1";

export interface WishlistEntry {
  itemId: string;
  /** ISO timestamp, so the list can be shown newest first. */
  at: string;
}

const EMPTY: WishlistEntry[] = [];
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cached: WishlistEntry[] = EMPTY;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Keeps only the rows that are a saved item, newest first. */
export function parseWishlist(raw: unknown): WishlistEntry[] {
  if (!Array.isArray(raw)) return EMPTY;
  const rows: WishlistEntry[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const { itemId, at } = row as Partial<WishlistEntry>;
    if (typeof itemId !== "string" || !itemId || seen.has(itemId)) continue;
    seen.add(itemId);
    rows.push({ itemId, at: typeof at === "string" ? at : "" });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

function getSnapshot(): WishlistEntry[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    cached = raw ? parseWishlist(JSON.parse(raw)) : EMPTY;
  } catch {
    cached = EMPTY;
  }
  return cached;
}

function getServerSnapshot(): WishlistEntry[] {
  return EMPTY;
}

/** What is saved for later, newest first. */
export function useWishlist(): WishlistEntry[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function write(rows: WishlistEntry[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
  } catch {
    toast.error("Could not save the wishlist");
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

export function isWished(rows: WishlistEntry[], itemId: string): boolean {
  return rows.some((row) => row.itemId === itemId);
}

/** Saves it, or takes it off again. Returns what the item is now. */
export function toggleWish(itemId: string, at = new Date().toISOString()): boolean {
  const rows = getSnapshot();
  if (isWished(rows, itemId)) {
    write(rows.filter((row) => row.itemId !== itemId));
    return false;
  }
  write([{ itemId, at }, ...rows]);
  return true;
}

export function removeWish(itemId: string) {
  return write(getSnapshot().filter((row) => row.itemId !== itemId));
}

export function clearWishlist() {
  return write([]);
}
