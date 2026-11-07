"use client";

/**
 * Global Ask TaskPilot host — FAB + chat panel.
 * Mounted from authenticated chrome (DashboardHeader / SettingsLayoutClient).
 */

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
import { useHydrated } from "@/lib/use-hydrated";

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function isMobileViewport() {
  return window.matchMedia("(max-width: 639px)").matches;
}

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

  const mobile = useSyncExternalStore(subscribeResize, isMobileViewport, () => false);
  const hydrated = useHydrated();

  // The stored view mode lives in localStorage, so it is read once on the client.
  const [viewModeRead, setViewModeRead] = useState(false);
  if (hydrated && !viewModeRead) {
    setViewModeRead(true);
    setViewMode(readChatViewMode());
  }

  const changeViewMode = useCallback((mode: ChatViewMode) => {
    setViewMode(mode);
    writeChatViewMode(mode);
  }, []);

  // Close the panel on navigation.
  const [openPathname, setOpenPathname] = useState(pathname);
  if (openPathname !== pathname) {
    setOpenPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    loadedForOpen.current = false;
  }, [pathname]);

  // The tip reads sessionStorage, so it is only considered on the client.
  const [tipCheckedFor, setTipCheckedFor] = useState<string | null>(null);
  if (hydrated && tipCheckedFor !== pathname) {
    setTipCheckedFor(pathname);
    if (
      pathname === "/dashboard" &&
      !hasSeenAssistantTip() &&
      !hasOpenedAssistant()
    ) {
      setShowTip(true);
    }
  }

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

  // Title an untitled thread with its first question once one is asked.
  const [titledFor, setTitledFor] = useState({ conversationId, exchanges: chat.exchanges });
  if (titledFor.conversationId !== conversationId || titledFor.exchanges !== chat.exchanges) {
    setTitledFor({ conversationId, exchanges: chat.exchanges });
    const question = chat.exchanges[0]?.question?.trim();
    if (conversationId && question) {
      setThreads((prev) => {
        const current = prev.find((thread) => thread.id === conversationId);
        if (!current || current.title?.trim()) return prev;
        return prev.map((thread) =>
          thread.id === conversationId ? { ...thread, title: question } : thread
        );
      });
    }
  }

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
