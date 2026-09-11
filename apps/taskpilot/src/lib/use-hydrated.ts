"use client";

import { useSyncExternalStore } from "react";

/** Nothing ever changes, so nothing ever needs to be told about it. */
function subscribe() {
  return () => {};
}

/**
 * False while the server's markup is being hydrated, true from the first client
 * render onwards.
 *
 * For screens whose data lives in localStorage: the server has no way to know
 * what is in there, so it renders the empty case. Without this a page that says
 * "not found" when it has no data flashes that message before the store is read.
 * `useSyncExternalStore` is used rather than an effect so the value is correct on
 * the render where it changes, and so no state is set from an effect.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
