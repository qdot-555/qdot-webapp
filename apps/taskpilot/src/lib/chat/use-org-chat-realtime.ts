"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { isOrgChatEnabled } from "./feature-flag";

/**
 * RLS-gated Realtime while Messages is open.
 * - Open thread: org_chat_messages + org_chat_message_receipts (ticks).
 * - Inbox: org_chat_threads (one or more org_id filters for portal).
 * Never read WAL payloads — refetch via REST after a signal.
 */
export function useOrgChatRealtime(opts: {
  enabled: boolean;
  threadId: string | null;
  /** Primary org (staff). Portal may pass multiple via orgIds. */
  orgId: string | null;
  /** When set (e.g. all linked portal orgs), subscribe to each. */
  orgIds?: string[] | null;
  onThreadSignal: () => void;
  onInboxSignal: () => void;
}): { threadLive: boolean; inboxLive: boolean } {
  const [threadLive, setThreadLive] = useState(false);
  const [inboxLive, setInboxLive] = useState(false);
  const onThreadRef = useRef(opts.onThreadSignal);
  const onInboxRef = useRef(opts.onInboxSignal);
  useLayoutEffect(() => {
    onThreadRef.current = opts.onThreadSignal;
    onInboxRef.current = opts.onInboxSignal;
  });

  const inboxOrgKey = (opts.orgIds?.length
    ? opts.orgIds
    : opts.orgId
      ? [opts.orgId]
      : []
  )
    .slice()
    .sort()
    .join(",");

  useEffect(() => {
    if (!opts.enabled || !opts.threadId || !isOrgChatEnabled()) {
      // Previous run's cleanup already reset this to false.
      return;
    }

    const supabase = createSupabaseBrowser();
    const channel = supabase
      .channel(`org-chat-msg:${opts.threadId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "org_chat_messages",
          filter: `thread_id=eq.${opts.threadId}`,
        },
        () => {
          onThreadRef.current();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "org_chat_message_receipts",
          filter: `thread_id=eq.${opts.threadId}`,
        },
        () => {
          onThreadRef.current();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setThreadLive(true);
        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setThreadLive(false);
        }
      });

    return () => {
      setThreadLive(false);
      void supabase.removeChannel(channel);
    };
  }, [opts.enabled, opts.threadId]);

  useEffect(() => {
    const orgIds = inboxOrgKey ? inboxOrgKey.split(",") : [];
    if (!opts.enabled || orgIds.length === 0 || !isOrgChatEnabled()) {
      // Previous run's cleanup already reset this to false.
      return;
    }

    const supabase = createSupabaseBrowser();
    let liveCount = 0;
    const channels = orgIds.map((orgId) => {
      const channel = supabase
        .channel(`org-chat-inbox:${orgId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "org_chat_threads",
            filter: `org_id=eq.${orgId}`,
          },
          () => {
            onInboxRef.current();
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            liveCount += 1;
            setInboxLive(true);
          }
          if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            liveCount = Math.max(0, liveCount - 1);
            if (liveCount === 0) setInboxLive(false);
          }
        });
      return channel;
    });

    return () => {
      setInboxLive(false);
      for (const channel of channels) {
        void supabase.removeChannel(channel);
      }
    };
  }, [opts.enabled, inboxOrgKey]);

  return { threadLive, inboxLive };
}
