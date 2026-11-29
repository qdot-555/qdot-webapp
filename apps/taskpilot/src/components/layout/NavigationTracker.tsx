"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { recordLocation } from "@/lib/navigation/previous-location";

function Tracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams?.toString() ?? "";
  useEffect(() => {
    if (pathname) recordLocation(qs ? `${pathname}?${qs}` : pathname);
  }, [pathname, qs]);
  return null;
}

/** Remembers the previous in-app page (see previous-location.ts). Renders nothing. */
export function NavigationTracker() {
  return (
    <Suspense fallback={null}>
      <Tracker />
    </Suspense>
  );
}
