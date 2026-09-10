"use client";

/**
 * One localStorage-backed list, read through `useSyncExternalStore`.
 *
 * The marketplace keeps several of these — categories, groups, price lists,
 * saved addresses, placed orders — and every one of them wants the same four
 * things: a snapshot that stays referentially stable so React does not re-render
 * forever, a server snapshot so hydration matches, a listener set so two views
 * of the same key update together, and a write that survives a full disk.
 *
 * Written once here, so a new list is a single call rather than another eighty
 * lines to get subtly wrong.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

export interface ListStore<T> {
  /** The stored list, stable across renders until something writes. */
  use: () => T[];
  /** Persist and notify. False — after a toast — when the write failed. */
  write: (rows: T[]) => boolean;
  /** The list outside a component, for an event handler that needs it. */
  read: () => T[];
}

export function createListStore<T>(
  key: string,
  /** Shown when the browser refuses the write, usually a full quota. */
  writeError = "Could not save changes"
): ListStore<T> {
  const EMPTY: T[] = [];
  const listeners = new Set<() => void>();
  let cachedRaw: string | null = null;
  let cached: T[] = EMPTY;

  function subscribe(onChange: () => void) {
    listeners.add(onChange);
    // Keeps a second tab in step, since both read the same storage key.
    window.addEventListener("storage", onChange);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onChange);
    };
  }

  function getSnapshot(): T[] {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return EMPTY;
    }
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      try {
        const parsed = raw ? JSON.parse(raw) : null;
        cached = Array.isArray(parsed) ? (parsed as T[]) : EMPTY;
      } catch {
        // A hand-edited or half-written key reads as empty rather than throwing
        // on a page load nobody can then get past.
        cached = EMPTY;
      }
    }
    return cached;
  }

  function getServerSnapshot(): T[] {
    return EMPTY;
  }

  // Declared, rather than an inline arrow, so the hook rules can see it is one.
  function useRows(): T[] {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  }

  function write(rows: T[]) {
    try {
      window.localStorage.setItem(key, JSON.stringify(rows));
    } catch {
      toast.error(writeError);
      return false;
    }
    listeners.forEach((l) => l());
    return true;
  }

  return { use: useRows, write, read: getSnapshot };
}
