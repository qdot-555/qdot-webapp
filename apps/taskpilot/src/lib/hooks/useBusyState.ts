"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type BusyRunner = <T>(fn: () => Promise<T>) => Promise<T>;

/**
 * Imperative async busy flag for fetch/local actions outside React Query.
 * Use with Button `loading={busy}` or LoadingSpinner.
 */
export function useBusyState(initial = false) {
  const [busy, setBusy] = useState(initial);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run: BusyRunner = useCallback(async (fn) => {
    setBusy(true);
    try {
      return await fn();
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, []);

  const setBusySafe = useCallback((value: boolean) => {
    setBusy(value);
  }, []);

  return { busy, run, setBusy: setBusySafe } as const;
}
