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
import {
  readChatViewMode,
  writeChatViewMode,
  type AssistantThread,
  type ChatViewMode,
} from "@/components/ChatUI/types";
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
  const [viewMode, setViewMode] = useState<ChatViewMode>("compact");
  const [threads, setThreads] = useState<AssistantThread[]>([]);
  const [switchingLabel, setSwitchingLabel] = useState<string | null>(null);
  const loadedForOpen = useRef(false);
  const requestRef = useRef(0);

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
    setViewMode(readChatViewMode());
    window.addEventListener("resize", mq);
    return () => window.removeEventListener("resize", mq);
  }, []);

  const changeViewMode = useCallback((mode: ChatViewMode) => {
    setViewMode(mode);
    writeChatViewMode(mode);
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

  const rememberThread = useCallback((thread: AssistantThread) => {
    setThreads((prev) => [thread, ...prev.filter((item) => item.id !== thread.id)]);
  }, []);

  const loadMessages = useCallback(
    async (id: string) => {
      const msgs = await fetch(`/api/assistant/conversations/${id}/messages`);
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
      setExchanges(exchangesFromMessages(msgData.messages ?? []) as Exchange[]);
      return msgData.conversation?.workspaceId ?? null;
    },
    [setExchanges]
  );

  const finishSwitch = useCallback((req: number, started: number) => {
    const wait = Math.max(0, 480 - (Date.now() - started));
    window.setTimeout(() => {
      if (requestRef.current !== req) return;
      setLoading(false);
      setSwitchingLabel(null);
    }, wait);
  }, []);

  const loadThread = useCallback(
    async (forceNew = false) => {
      const req = ++requestRef.current;
      const started = Date.now();
      setLoading(true);
      setLoadError(false);
      if (forceNew) setSwitchingLabel("New chat");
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
            conversation?: AssistantThread & { createdAt?: string };
          };
          const conversation = data.conversation;
          setConversationId(conversation?.id ?? null);
          setWorkspaceId(conversation?.workspaceId ?? null);
          setExchanges([]);
          if (conversation) {
            rememberThread({
              id: conversation.id,
              workspaceId: conversation.workspaceId,
              title: conversation.title ?? null,
              updatedAt: conversation.updatedAt ?? conversation.createdAt ?? new Date().toISOString(),
            });
          }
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
          conversations?: AssistantThread[];
        };
        setThreads(listData.conversations ?? []);

        let id = listData.latestId ?? null;
        let ws = listData.conversations?.[0]?.workspaceId ?? null;

        if (!id) {
          const created = await fetch("/api/assistant/conversations", {
            method: "POST",
          });
          if (!created.ok) throw new Error("create failed");
          const data = (await created.json()) as {
            conversation?: AssistantThread & { createdAt?: string };
          };
          const conversation = data.conversation;
          id = conversation?.id ?? null;
          ws = conversation?.workspaceId ?? null;
          setExchanges([]);
          if (conversation) {
            rememberThread({
              id: conversation.id,
              workspaceId: conversation.workspaceId,
              title: conversation.title ?? null,
              updatedAt:
                conversation.updatedAt ?? conversation.createdAt ?? new Date().toISOString(),
            });
          }
        } else {
          ws = (await loadMessages(id)) ?? ws;
        }

        setConversationId(id);
        setWorkspaceId(ws);
      } catch {
        if (requestRef.current === req) setLoadError(true);
      } finally {
        if (requestRef.current !== req) return;
        if (forceNew) finishSwitch(req, started);
        else {
          setLoading(false);
          setSwitchingLabel(null);
        }
      }
    },
    [setExchanges, rememberThread, loadMessages, finishSwitch]
  );

  const selectThread = useCallback(
    async (id: string) => {
      if (id === conversationId) return;
      const req = ++requestRef.current;
      const started = Date.now();
      const thread = threads.find((item) => item.id === id);
      setSwitchingLabel(thread?.title?.trim() || "New chat");
      setLoading(true);
      setLoadError(false);
      try {
        const ws = await loadMessages(id);
        if (requestRef.current !== req) return;
        setConversationId(id);
        setWorkspaceId(ws ?? thread?.workspaceId ?? null);
      } catch {
        if (requestRef.current === req) setLoadError(true);
      } finally {
        finishSwitch(req, started);
      }
    },
    [conversationId, threads, loadMessages, finishSwitch]
  );

  useEffect(() => {
    if (open && !loadedForOpen.current) {
      loadedForOpen.current = true;
      void loadThread();
    }
  }, [open, loadThread]);

  useEffect(() => {
    const question = chat.exchanges[0]?.question?.trim();
    if (!conversationId || !question) return;
    setThreads((prev) => {
      const current = prev.find((thread) => thread.id === conversationId);
      if (!current || current.title?.trim()) return prev;
      return prev.map((thread) =>
        thread.id === conversationId ? { ...thread, title: question } : thread
      );
    });
  }, [conversationId, chat.exchanges]);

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
    setThreads((prev) => prev.filter((thread) => thread.id !== conversationId));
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
        viewMode={viewMode}
        onViewModeChange={changeViewMode}
        threads={threads}
        activeThreadId={conversationId}
        onSelectThread={(threadId) => {
          void selectThread(threadId);
        }}
        switchingLabel={switchingLabel}
      />
    </>
  );
}
