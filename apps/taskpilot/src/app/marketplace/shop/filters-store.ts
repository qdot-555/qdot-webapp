"use client";

/**
 * The one set of filters the shop is looking through.
 *
 * The search box sits in the bar above every page of the shop and the rail sits
 * beside the grid, and the two narrow the same list — so neither can own the
 * state. It lives here instead: a module value read through
 * `useSyncExternalStore`, the same way the cart and the language are read.
 *
 * Deliberately not stored in the browser. A cart should survive a refresh; a
 * half-typed search should not, or a buyer comes back tomorrow to a shop that
 * looks as though it has three items in it.
 */

import { useSyncExternalStore } from "react";
import { EMPTY_FILTERS, type ShopFilters } from "./shop-filters";

const listeners = new Set<() => void>();
let current: ShopFilters = EMPTY_FILTERS;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function getSnapshot(): ShopFilters {
  return current;
}

/** What the grid, the rail and the search box are all looking at. */
export function useShopFilters(): ShopFilters {
  // The same snapshot on the server as in the browser: nothing is filtered until
  // a buyer filters it, so the first paint matches either way.
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function setShopFilters(next: ShopFilters) {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Back to the whole shop. Also what a test wants between cases. */
export function resetShopFilters() {
  setShopFilters(EMPTY_FILTERS);
}
