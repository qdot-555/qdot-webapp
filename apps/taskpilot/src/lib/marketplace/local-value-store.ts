"use client";

/**
 * One localStorage-backed value, read through `useSyncExternalStore`.
 *
 * The sibling of `createListStore`, for the settings that are a single thing
 * rather than a list — the storefront's language, the address a buyer is
 * shopping for. Same four guarantees: a stable snapshot, a server snapshot so
 * hydration matches, a listener set so every view of the key updates together,
 * and a write that survives a refusal.
 *
 * A stored value is whatever a previous release wrote, so `parse` is given the
 * raw parsed JSON and returns null for anything it does not recognise — the
 * fallback is used instead of a half-read setting breaking the page.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";

export interface ValueStore<T> {
  /** The stored value, or the fallback. Stable across renders until a write. */
  use: () => T;
  /** The value outside a component, for an event handler that needs it. */
  read: () => T;
  /** Persist and notify. False — after a toast — when the write failed. */
  write: (value: T) => boolean;
}

export function createValueStore<T>(
  key: string,
  fallback: T,
  parse: (raw: unknown) => T | null,
  /** Shown when the browser refuses the write, usually a full quota. */
  writeError = "Could not save changes"
): ValueStore<T> {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null = null;
  let cached: T = fallback;

  function subscribe(onChange: () => void) {
    listeners.add(onChange);
    // Keeps a second tab in step, since both read the same storage key.
    window.addEventListener("storage", onChange);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onChange);
    };
  }

  function getSnapshot(): T {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return fallback;
    }
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      try {
        cached = (raw ? parse(JSON.parse(raw)) : null) ?? fallback;
      } catch {
        // A hand-edited or half-written key reads as the fallback rather than
        // throwing on a page load nobody can then get past.
        cached = fallback;
      }
    }
    return cached;
  }

  function getServerSnapshot(): T {
    return fallback;
  }

  // Declared, rather than an inline arrow, so the hook rules can see it is one.
  function useValue(): T {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  }

  function write(value: T) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      toast.error(writeError);
      return false;
    }
    listeners.forEach((l) => l());
    return true;
  }

  return { use: useValue, read: getSnapshot, write };
}
