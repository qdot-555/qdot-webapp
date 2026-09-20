"use client";

/**
 * Global Ask TaskPilot host — FAB + chat panel.
 * Mounted from authenticated chrome (DashboardHeader / SettingsLayoutClient).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { isFloatingAssistantEnabled } from "@/lib/assistant/feature-flag";
import {
  useAssistantChromeHidden,
  useMessagesHubOpen,
} from "@/lib/assistant/use-chrome-hidden";
import {
  exchangesFromMessages,
  useAssistantChat,
  type Exchange,
} from "@/lib/assistant/use-assistant-chat";
import {
  hasOpenedAssistant,
  hasSeenAssistantTip,
  markAssistantOpened,
  markAssistantTipSeen,
} from "@/lib/assistant/fab-position";
import AssistantFab from "@/components/assistant/AssistantFab";
import AssistantChatPanel from "@/components/assistant/AssistantChatPanel";
import { cn } from "@/lib/utils";

interface FloatingAssistantHostProps {
  userName?: string;
}

export default function FloatingAssistantHost({
  userName,
}: FloatingAssistantHostProps) {
  if (!isFloatingAssistantEnabled()) return null;
  return <FloatingAssistantHostInner userName={userName} />;
}

function FloatingAssistantHostInner({ userName }: FloatingAssistantHostProps) {
  const pathname = usePathname();
  const panelId = useId();
  const chromeHidden = useAssistantChromeHidden();
  const messagesOpen = useMessagesHubOpen();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [showTip, setShowTip] = useState(false);
  const [authorized, setAuthorized] = useState(true);
  const loadedForOpen = useRef(false);

  const chat = useAssistantChat({
    name: userName,
    conversationId,
    workspaceId,
  });

  const setExchanges = chat.setExchanges;

  useEffect(() => {
    function mq() {
      setMobile(window.matchMedia("(max-width: 639px)").matches);
    }
    mq();
    window.addEventListener("resize", mq);
    return () => window.removeEventListener("resize", mq);
  }, []);

  useEffect(() => {
    setOpen(false);
    loadedForOpen.current = false;
  }, [pathname]);

  useEffect(() => {
    if (
      pathname === "/dashboard" &&
      !hasSeenAssistantTip() &&
      !hasOpenedAssistant()
    ) {
      setShowTip(true);
    }
  }, [pathname]);

  const loadThread = useCallback(
    async (forceNew = false) => {
      setLoading(true);
      setLoadError(false);
      try {
        if (forceNew) {
          const created = await fetch("/api/assistant/conversations", {
            method: "POST",
          });
          if (created.status === 401) {
            setAuthorized(false);
            return;
          }
          if (!created.ok) throw new Error("create failed");
          const data = (await created.json()) as {
            conversation?: { id: string; workspaceId: string };
          };
          setConversationId(data.conversation?.id ?? null);
          setWorkspaceId(data.conversation?.workspaceId ?? null);
          setExchanges([]);
          return;
        }

        const list = await fetch("/api/assistant/conversations");
        if (list.status === 401) {
          setAuthorized(false);
          return;
        }
        if (!list.ok) throw new Error("list failed");
        const listData = (await list.json()) as {
          latestId?: string | null;
          conversations?: { id: string; workspaceId: string }[];
        };

        let id = listData.latestId ?? null;
        let ws = listData.conversations?.[0]?.workspaceId ?? null;

        if (!id) {
          const created = await fetch("/api/assistant/conversations", {
            method: "POST",
          });
          if (!created.ok) throw new Error("create failed");
          const data = (await created.json()) as {
            conversation?: { id: string; workspaceId: string };
          };
          id = data.conversation?.id ?? null;
          ws = data.conversation?.workspaceId ?? null;
          setExchanges([]);
        } else {
          const msgs = await fetch(
            `/api/assistant/conversations/${id}/messages`
          );
          if (!msgs.ok) throw new Error("messages failed");
          const msgData = (await msgs.json()) as {
            conversation?: { workspaceId: string };
            messages?: Array<{
              id: string;
              role: string;
              body: string;
              payload: unknown;
              status: string;
              clientExchangeId: string;
            }>;
          };
          ws = msgData.conversation?.workspaceId ?? ws;
          setExchanges(
            exchangesFromMessages(msgData.messages ?? []) as Exchange[]
          );
        }

        setConversationId(id);
        setWorkspaceId(ws);
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    },
    [setExchanges]
  );

  useEffect(() => {
    if (open && !loadedForOpen.current) {
      loadedForOpen.current = true;
      void loadThread();
    }
  }, [open, loadThread]);

  const handleOpen = useCallback(() => {
    setOpen(true);
    markAssistantOpened();
    setShowTip(false);
    markAssistantTipSeen();
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  const handleNewChat = useCallback(() => {
    void loadThread(true);
  }, [loadThread]);

  const handleDelete = useCallback(async () => {
    if (!conversationId) {
      void loadThread(true);
      return;
    }
    await fetch(`/api/assistant/conversations/${conversationId}`, {
      method: "DELETE",
    });
    setConversationId(null);
    setExchanges([]);
    void loadThread(true);
  }, [conversationId, setExchanges, loadThread]);

  if (!authorized) return null;

  return (
    <>
      {showTip && pathname === "/dashboard" && !chromeHidden && !open && !messagesOpen && (
        <div
          className={cn(
            "pointer-events-none fixed bottom-24 right-5 z-[60] max-w-[220px]",
            "rounded-xl border border-border/70 bg-card px-3 py-2 text-sm shadow-[var(--elevation-2)]"
          )}
          role="status"
        >
          Ask moved here — tap the sparkle button anytime.
        </div>
      )}
      <AssistantFab
        open={open}
        onOpen={handleOpen}
        panelId={panelId}
        hidden={chromeHidden || open || messagesOpen}
        pulse={pathname === "/dashboard"}
      />
      <AssistantChatPanel
        id={panelId}
        open={open && !chromeHidden && !messagesOpen}
        mobile={mobile}
        onClose={handleClose}
        onNewChat={handleNewChat}
        onDeleteChat={() => void handleDelete()}
        loading={loading}
        loadError={loadError}
        onRetry={() => {
          loadedForOpen.current = false;
          void loadThread();
          loadedForOpen.current = true;
        }}
        query={chat.query}
        setQuery={chat.setQuery}
        files={chat.files}
        setFiles={chat.setFiles}
        fileProblem={chat.fileProblem}
        setFileProblem={chat.setFileProblem}
        exchanges={chat.exchanges}
        ask={chat.ask}
        confirm={chat.confirm}
        cancel={chat.cancel}
      />
    </>
  );
}
