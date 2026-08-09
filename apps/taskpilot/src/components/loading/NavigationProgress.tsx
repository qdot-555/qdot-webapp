"use client";

import { useEffect, useRef, useState, Suspense, startTransition } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ?? "";
  const [visible, setVisible] = useState(false);
  const [complete, setComplete] = useState(false);
  const first = useRef(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    if (hideTimer.current) clearTimeout(hideTimer.current);

    const startId = window.setTimeout(() => {
      startTransition(() => {
        setComplete(false);
        setVisible(true);
      });
    }, 0);

    const doneTimer = window.setTimeout(() => {
      startTransition(() => setComplete(true));
      hideTimer.current = setTimeout(() => {
        startTransition(() => {
          setVisible(false);
          setComplete(false);
        });
      }, 200);
    }, 400);

    return () => {
      clearTimeout(startId);
      clearTimeout(doneTimer);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [pathname, search]);

  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden bg-transparent"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={complete ? 100 : 40}
    >
      <div
        className={cn(
          "h-full bg-primary transition-transform duration-300 ease-out motion-reduce:transition-none",
          complete ? "w-full translate-x-0" : "w-1/3 animate-pulse motion-reduce:animate-none"
        )}
      />
    </div>
  );
}

/** Suspense wrapper required for useSearchParams in the App Router. */
export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
