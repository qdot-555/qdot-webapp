"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { isOrgChatEnabled } from "./feature-flag";

/**
 * RLS-gated Realtime only. Inbox listens to thread metadata (no body).
 * Open thread listens to message rows for that thread_id. Never read WAL body.
 */
export function useOrgChatRealtime(opts: {
  enabled: boolean;
  threadId: string | null;
  orgId: string | null;
  onThreadSignal: () => void;
  onInboxSignal: () => void;
}): { threadLive: boolean; inboxLive: boolean } {
  const [threadLive, setThreadLive] = useState(false);
  const [inboxLive, setInboxLive] = useState(false);
  const onThreadRef = useRef(opts.onThreadSignal);
  const onInboxRef = useRef(opts.onInboxSignal);
  onThreadRef.current = opts.onThreadSignal;
  onInboxRef.current = opts.onInboxSignal;

  useEffect(() => {
    if (!opts.enabled || !opts.threadId || !isOrgChatEnabled()) {
      setThreadLive(false);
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
    if (!opts.enabled || !opts.orgId || !isOrgChatEnabled()) {
      setInboxLive(false);
      return;
    }

    const supabase = createSupabaseBrowser();
    const channel = supabase
      .channel(`org-chat-inbox:${opts.orgId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "org_chat_threads",
          filter: `org_id=eq.${opts.orgId}`,
        },
        () => {
          onInboxRef.current();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setInboxLive(true);
        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setInboxLive(false);
        }
      });

    return () => {
      setInboxLive(false);
      void supabase.removeChannel(channel);
    };
  }, [opts.enabled, opts.orgId]);

  return { threadLive, inboxLive };
}
