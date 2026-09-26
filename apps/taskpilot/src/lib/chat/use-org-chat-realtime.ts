"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { isOrgChatEnabled } from "./feature-flag";

/**
 * Thread-scoped Realtime signal only. Inbox uses polling.
 * Never read WAL `record.body`.
 */
export function useOrgChatRealtime(opts: {
  enabled: boolean;
  threadId: string | null;
  onSignal: () => void;
}): { live: boolean } {
  const [live, setLive] = useState(false);
  const onSignalRef = useRef(opts.onSignal);
  onSignalRef.current = opts.onSignal;

  useEffect(() => {
    if (!opts.enabled || !opts.threadId || !isOrgChatEnabled()) {
      setLive(false);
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
          onSignalRef.current();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setLive(true);
        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setLive(false);
        }
      });

    return () => {
      setLive(false);
      void supabase.removeChannel(channel);
    };
  }, [opts.enabled, opts.threadId]);

  return { live };
}
