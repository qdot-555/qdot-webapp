"use client";

import { useEffect, useState } from "react";
import { isOrgChatEnabled } from "./feature-flag";

const HEARTBEAT_MS = 25_000;
const POLL_MS = 20_000;

/**
 * Membership-gated presence. Heartbeat and reads go through Next.js.
 * No public Realtime channel — org UUID alone is not enough.
 */
export function useOrgChatPresence(opts: {
  enabled: boolean;
  orgId: string | null;
  userId: string;
  portal: boolean;
}): { onlineUserIds: ReadonlySet<string>; ready: boolean } {
  const [onlineUserIds, setOnlineUserIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!opts.enabled || !opts.orgId || !opts.userId || !isOrgChatEnabled()) {
      // Previous run's cleanup already reset presence.
      return;
    }

    const orgId = opts.orgId;
    const portalQs = opts.portal ? "?portal=1" : "";
    let cancelled = false;

    async function heartbeat() {
      try {
        await fetch(`/api/chat/presence${portalQs}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId, portal: opts.portal || undefined }),
        });
      } catch {
        /* best-effort */
      }
    }

    async function refresh() {
      try {
        const qs = new URLSearchParams({ orgId });
        if (opts.portal) qs.set("portal", "1");
        const res = await fetch(`/api/chat/presence?${qs}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { userIds?: string[] };
        if (cancelled) return;
        setOnlineUserIds(new Set(data.userIds ?? []));
        setReady(true);
      } catch {
        if (!cancelled) setReady(false);
      }
    }

    void Promise.all([heartbeat(), refresh()]);
    const beat = window.setInterval(() => {
      if (document.visibilityState === "visible") void heartbeat();
    }, HEARTBEAT_MS);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(beat);
      window.clearInterval(poll);
      setOnlineUserIds(new Set());
      setReady(false);
    };
  }, [opts.enabled, opts.orgId, opts.userId, opts.portal]);

  return { onlineUserIds, ready };
}
