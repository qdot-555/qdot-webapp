"use client";

import { useEffect } from "react";
import {
  isWebPushSupported,
  registerPushServiceWorker,
  syncPushSubscription,
} from "@/lib/push/client";

/**
 * Registers the service worker and re-syncs an existing granted subscription.
 * Does not prompt for permission (that requires an explicit user gesture).
 */
export default function BrowserPushProvider() {
  useEffect(() => {
    if (!isWebPushSupported()) return;

    let cancelled = false;

    (async () => {
      try {
        await registerPushServiceWorker();
        if (cancelled) return;
        if (Notification.permission === "granted") {
          await syncPushSubscription();
        }
      } catch (err) {
        console.error("[Push] provider init failed:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
