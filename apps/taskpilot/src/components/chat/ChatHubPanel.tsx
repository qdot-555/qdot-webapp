"use client";

/**
 * Messages hub: searchable chat list, contact pickers for Internal
 * (teammates) and Customer (portal-linked), bubble transcript.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Headphones,
  MessageCircle,
  Plus,
  SendHorizontal,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";
import type { ChatKind, InboxThread } from "@/lib/chat/types";
import {
  ChatAvatar,
  ChatEmptyState,
  ChatSearchField,
  FIELD_CLASS,
  FilterChip,
  KindBadge,
  ROW_CLASS,
  SectionLabel,
  ThreadListSkeleton,
  UnreadDot,
  avatarTone,
  initials,
  kindMeta,
  safePhotoUrl,
} from "@/components/chat/chat-ui";

type Filter = "all" | ChatKind;
type ComposeMode = null | "menu" | ChatKind;

interface MemberOption {
  userId: string;
  displayName: string | null;
  email?: string | null;
  avatarUrl?: string | null;
}

interface CustomerOption {
  id: string;
  customerName: string;
  email: string;
  userId: string | null;
  avatarUrl?: string | null;
}

interface MessageRow {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: string;
  displayName: string | null;
}

interface ChatHubPanelProps {
  id: string;
  open: boolean;
  mobile: boolean;
  onClose: () => void;
  orgId: string | null;
  canCreate: boolean;
  isPortal: boolean;
  currentUserId: string;
  initialThreadId?: string | null;
  members: MemberOption[];
  /** Stable — load teammates only when compose needs them / cache miss. */
  onNeedMembers: (force?: boolean) => void;
  onUnreadChange?: (count: number) => void;
  /** Personal workspace — show switch-org empty state. */
  noOrg?: boolean;
}

function threadTitle(t: InboxThread, currentUserId: string): string {
  if (t.title) return t.title;
  const others = t.participants.filter((p) => p.userId !== currentUserId);
  if (others.length === 0) return "Chat";
  return others.map((p) => p.displayName || "Member").join(", ");
}

function threadAvatarLabel(t: InboxThread, currentUserId: string): string {
  if (t.kind === "group") return initials(t.title, "G");
  if (t.kind === "customer") return initials(t.title, "C");
  const other = t.participants.find((p) => p.userId !== currentUserId);
  return initials(other?.displayName, "M");
}

function threadAvatarSrc(t: InboxThread, currentUserId: string): string | null {
  if (t.kind === "group") {
    const withPhoto = t.participants.find((p) => p.avatarUrl);
    return safePhotoUrl(withPhoto?.avatarUrl);
  }
  const other = t.participants.find((p) => p.userId !== currentUserId);
  return safePhotoUrl(other?.avatarUrl);
}

function formatListTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Yesterday";
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatBubbleTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const MAX_BOX_HEIGHT = 120;

function grow(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`;
}

function sameMessages(a: MessageRow[], b: MessageRow[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.id !== b[i]!.id || a[i]!.body !== b[i]!.body) return false;
  }
  return true;
}

export default function ChatHubPanel({
  id,
  open,
  mobile,
  onClose,
  orgId,
  canCreate,
  isPortal,
  currentUserId,
  initialThreadId,
  members,
  onNeedMembers,
  onUnreadChange,
  noOrg = false,
}: ChatHubPanelProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [loading, setLoading] = useState(false);
  const [listQuery, setListQuery] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [compose, setCompose] = useState<ComposeMode>(null);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [pickUserIds, setPickUserIds] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  const [peopleQuery, setPeopleQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const transcript = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const drafts = useRef<Record<string, string>>({});
  const customersLoadedFor = useRef<string | null>(null);
  const inboxAbort = useRef<AbortController | null>(null);
  const messagesAbort = useRef<AbortController | null>(null);
  const onUnreadChangeRef = useRef(onUnreadChange);
  onUnreadChangeRef.current = onUnreadChange;
  const inputId = useId();
  const searchId = useId();
  const peopleSearchId = useId();
  const titleId = useId();

  const loadInbox = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent && inboxAbort.current) return;
      inboxAbort.current?.abort();
      const ac = new AbortController();
      inboxAbort.current = ac;
      if (!opts?.silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (orgId && !isPortal) qs.set("orgId", orgId);
        if (isPortal) qs.set("portal", "1");
        if (filter !== "all") qs.set("kind", filter);
        const res = await fetch(`/api/chat/threads?${qs}`, { signal: ac.signal });
        if (res.status === 401) return;
        if (!res.ok) throw new Error("Failed to load");
        const data = (await res.json()) as { threads?: InboxThread[] };
        const next = data.threads ?? [];
        setThreads(next);
        if (filter === "all") {
          onUnreadChangeRef.current?.(next.filter((t) => t.unread).length);
        }
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        if (!opts?.silent) setError("Couldn’t load messages");
      } finally {
        if (inboxAbort.current === ac) {
          inboxAbort.current = null;
        }
        if (!opts?.silent) setLoading(false);
      }
    },
    [orgId, filter, isPortal]
  );

  const loadMessages = useCallback(async (threadId: string, opts?: { initial?: boolean }) => {
    messagesAbort.current?.abort();
    const ac = new AbortController();
    messagesAbort.current = ac;
    try {
      const res = await fetch(`/api/chat/threads/${threadId}/messages`, {
        signal: ac.signal,
      });
      if (!res.ok) {
        if (opts?.initial) setError("Couldn’t load this chat");
        return;
      }
      const data = (await res.json()) as { messages?: MessageRow[] };
      const next = data.messages ?? [];
      setMessages((prev) => (sameMessages(prev, next) ? prev : next));
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    } finally {
      if (messagesAbort.current === ac) {
        messagesAbort.current = null;
        setMessagesLoading(false);
      }
    }
  }, []);

  const loadCustomers = useCallback(async (force = false) => {
    if (!orgId) return;
    if (!force && customersLoadedFor.current === orgId) return;
    setLoadingPeople(true);
    try {
      const res = await fetch(`/api/chat/customers?orgId=${orgId}`);
      if (res.ok) {
        const data = (await res.json()) as { customers?: CustomerOption[] };
        setCustomers(data.customers ?? []);
        customersLoadedFor.current = orgId;
      }
    } finally {
      setLoadingPeople(false);
    }
  }, [orgId]);

  useEffect(() => {
    if (!open || noOrg) return;
    void loadInbox();
    const t = window.setInterval(() => void loadInbox({ silent: true }), 10_000);
    function onFocus() {
      void loadInbox({ silent: true });
    }
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [open, loadInbox, noOrg]);

  useEffect(() => {
    if (!open || noOrg || !canCreate || isPortal || !orgId) return;
    onNeedMembers(true);
    void loadCustomers(true);
  }, [open, noOrg, canCreate, isPortal, orgId, onNeedMembers, loadCustomers]);

  useEffect(() => {
    if (initialThreadId && open) {
      setActiveId(initialThreadId);
      setCompose(null);
    }
  }, [initialThreadId, open]);

  useEffect(() => {
    if (!open || !activeId) return;
    const threadId = activeId;
    setMessagesLoading(true);
    setMessages([]);
    setDraft(drafts.current[threadId] ?? "");
    void loadMessages(threadId, { initial: true });
    const t = window.setInterval(() => void loadMessages(threadId), 3_000);
    function onFocus() {
      void loadMessages(threadId);
    }
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [open, activeId, loadMessages]);

  useEffect(() => {
    const el = transcript.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    if (nearBottom || messagesLoading) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, activeId, messagesLoading]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      if (activeId && !compose) {
        composerRef.current?.focus();
        grow(composerRef.current);
      } else {
        panelRef.current
          ?.querySelector<HTMLElement>("input, textarea")
          ?.focus();
      }
    }, 50);
    return () => window.clearTimeout(t);
  }, [open, activeId, compose]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (activeId || compose) {
          setActiveId(null);
          setCompose(null);
          setPeopleQuery("");
        } else {
          onClose();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, activeId, compose]);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const root = panelRef.current;
    function onTab(e: KeyboardEvent) {
      if (e.key !== "Tab") return;
      const focusable = root.querySelectorAll<HTMLElement>(
        'button, [href], textarea, input, select, [tabindex]:not([tabindex="-1"])'
      );
      const list = Array.from(focusable).filter(
        (n) => !n.hasAttribute("disabled") && n.offsetParent !== null
      );
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    root.addEventListener("keydown", onTab);
    return () => root.removeEventListener("keydown", onTab);
  }, [open, activeId, compose]);

  useEffect(() => {
    if (!open || !mobile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, mobile]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeId) ?? null,
    [threads, activeId]
  );

  const filteredThreads = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => {
      const title = threadTitle(t, currentUserId).toLowerCase();
      const preview = (t.preview || "").toLowerCase();
      return title.includes(q) || preview.includes(q);
    });
  }, [threads, listQuery, currentUserId]);

  const teammateList = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    return members
      .filter((m) => m.userId !== currentUserId)
      .filter((m) => {
        if (!q) return true;
        const name = (m.displayName || "").toLowerCase();
        const email = (m.email || "").toLowerCase();
        return name.includes(q) || email.includes(q);
      })
      .sort((a, b) =>
        (a.displayName || a.email || "").localeCompare(b.displayName || b.email || "")
      );
  }, [members, currentUserId, peopleQuery]);

  const customerList = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (!q) return true;
        return (
          c.customerName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.customerName.localeCompare(b.customerName));
  }, [customers, peopleQuery]);

  async function send() {
    if (!activeId || !draft.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/chat/threads/${activeId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: draft }),
      });
      if (!res.ok) throw new Error("send failed");
      setDraft("");
      if (activeId) drafts.current[activeId] = "";
      await loadMessages(activeId);
      await loadInbox({ silent: true });
    } catch {
      setError("Couldn’t send");
    } finally {
      setSending(false);
    }
  }

  async function openCompose(kind: ChatKind) {
    setCompose(kind);
    setPickUserIds([]);
    setGroupTitle("");
    setPeopleQuery("");
    setError(null);
    if (kind === "dm" || kind === "group") {
      onNeedMembers(true);
    }
    if (kind === "customer") {
      await loadCustomers(true);
    }
  }

  async function startDm(otherUserId: string) {
    if (!orgId || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/chat/threads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "dm", orgId, otherUserId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        thread?: { id: string };
      };
      if (!res.ok || !data.thread) {
        setError(data.error ?? "Couldn’t start chat");
        return;
      }
      setCompose(null);
      setPeopleQuery("");
      await loadInbox({ silent: true });
      setActiveId(data.thread.id);
    } catch {
      setError("Couldn’t start chat");
    } finally {
      setCreating(false);
    }
  }

  async function startCustomer(customerId: string) {
    if (!orgId || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/chat/threads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "customer", orgId, customerId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        thread?: { id: string };
      };
      if (!res.ok || !data.thread) {
        setError(data.error ?? "Couldn’t start chat");
        return;
      }
      setCompose(null);
      setPeopleQuery("");
      await loadInbox({ silent: true });
      setActiveId(data.thread.id);
    } catch {
      setError("Couldn’t start chat");
    } finally {
      setCreating(false);
    }
  }

  async function createGroup() {
    if (!orgId || creating) return;
    if (!groupTitle.trim() || pickUserIds.length < 1) {
      setError("Add a group name and at least one teammate");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/chat/threads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "group",
          orgId,
          title: groupTitle,
          memberUserIds: pickUserIds,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        thread?: { id: string };
      };
      if (!res.ok || !data.thread) {
        setError(data.error ?? "Couldn’t create group");
        return;
      }
      setCompose(null);
      setPeopleQuery("");
      await loadInbox({ silent: true });
      setActiveId(data.thread.id);
    } catch {
      setError("Couldn’t create group");
    } finally {
      setCreating(false);
    }
  }

  function goBack() {
    setActiveId(null);
    setCompose(null);
    setPeopleQuery("");
    setError(null);
    void loadInbox();
  }

  if (!open) return null;

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "dm", label: "Internal" },
    { id: "customer", label: "Customer" },
    { id: "group", label: "Groups" },
  ];

  const headerTitle = compose
    ? compose === "menu"
      ? "New chat"
      : compose === "dm"
        ? "Message teammate"
        : compose === "customer"
          ? "Message customer"
          : "New group"
    : activeThread
      ? threadTitle(activeThread, currentUserId)
      : "Messages";

  const headerSubtitle = compose
    ? compose === "menu"
      ? "Teammates, customers, or a group"
      : compose === "dm"
        ? "Pick someone on your team"
        : compose === "customer"
          ? "Pick a portal customer"
          : "Name the group, then add people"
    : activeThread
      ? [
          kindMeta(activeThread.kind).label,
          activeThread.participants.length > 2
            ? `${activeThread.participants.length} people`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : isPortal
        ? "Support with your team"
        : "Teammates and customers";

  const inThread = !!activeId && !compose;
  const inCompose = !!compose;

  return (
    <>
      {mobile && (
        <button
          type="button"
          aria-label="Close messages"
          className="fixed inset-0 z-[100] bg-black/50"
          onClick={onClose}
        />
      )}
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-chat-hub="open"
        className={cn(
          "fixed z-[100] flex flex-col overflow-hidden border border-border bg-card text-card-foreground shadow-[var(--elevation-3)]",
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-200",
          "motion-reduce:animate-none",
          mobile
            ? "inset-x-0 bottom-0 h-[min(85dvh,720px)] rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
            : "bottom-6 right-5 h-[min(640px,calc(100dvh-5.5rem))] w-[min(400px,calc(100vw-1.5rem))] rounded-2xl"
        )}
      >
        {mobile && (
          <div
            className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border"
            aria-hidden
          />
        )}
        <header className="flex shrink-0 items-center gap-2 border-b border-border bg-card px-2 py-2.5">
          {(inThread || inCompose) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-foreground"
              aria-label="Back"
              onClick={goBack}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          {inThread && activeThread ? (
            <ChatAvatar
              label={threadAvatarLabel(activeThread, currentUserId)}
              src={threadAvatarSrc(activeThread, currentUserId)}
              tone={avatarTone(activeThread.kind)}
              size="sm"
            />
          ) : (
            <span className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MessageCircle className="h-4 w-4" aria-hidden />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="truncate font-[family-name:var(--font-display)] text-[15px] font-semibold leading-tight text-foreground"
            >
              {headerTitle}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {headerSubtitle}
            </p>
          </div>
          {!inThread && !inCompose && canCreate && !isPortal && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-primary hover:bg-primary/10 hover:text-primary"
              aria-label="New chat"
              onClick={() => setCompose("menu")}
            >
              <Plus className="h-5 w-5" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-muted-foreground hover:text-foreground"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </Button>
        </header>

        {error && (
          <p
            role="alert"
            className="border-b border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {error}
          </p>
        )}

        {!inThread && !inCompose && (
          <div className="flex min-h-0 flex-1 flex-col bg-card">
            {noOrg ? (
              <ChatEmptyState
                title="Switch to an organization"
                body="Messages are for teammates and customers in an org workspace. Use the workspace switcher in the header."
              />
            ) : (
              <>
                <ChatSearchField
                  id={searchId}
                  value={listQuery}
                  onChange={setListQuery}
                  label="Search chats"
                  placeholder="Search chats…"
                />

                {!isPortal && (
                  <div
                    className="flex gap-1 overflow-x-auto px-3 pb-2"
                    role="tablist"
                    aria-label="Chat type"
                  >
                    {filters.map((f) => (
                      <FilterChip
                        key={f.id}
                        active={filter === f.id}
                        onClick={() => setFilter(f.id)}
                      >
                        {f.label}
                      </FilterChip>
                    ))}
                  </div>
                )}

                <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  {loading && threads.length === 0 && (
                    <li>
                      <ThreadListSkeleton />
                    </li>
                  )}

                  {!loading && filteredThreads.length === 0 && (
                    <li>
                      <ChatEmptyState
                        title={
                          listQuery
                            ? "No chats match your search"
                            : isPortal
                              ? "No support chats yet"
                              : filter === "dm"
                                ? "No internal chats yet"
                                : filter === "customer"
                                  ? "No customer chats yet"
                                  : filter === "group"
                                    ? "No groups yet"
                                    : "No chats yet"
                        }
                        body={
                          isPortal
                            ? "Your team will start a conversation when they need you."
                            : canCreate
                              ? "Use New chat to message a teammate, a customer, or start a group."
                              : "You’ll see conversations you’re part of here."
                        }
                      />
                    </li>
                  )}

                  {filteredThreads.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(t.id)}
                        className={cn(
                          ROW_CLASS,
                          t.unread &&
                            "bg-primary/10 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary relative"
                        )}
                      >
                        <ChatAvatar
                          label={threadAvatarLabel(t, currentUserId)}
                          src={threadAvatarSrc(t, currentUserId)}
                          tone={avatarTone(t.kind)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span
                              className={cn(
                                "truncate text-[15px] text-foreground",
                                t.unread ? "font-semibold" : "font-medium"
                              )}
                            >
                              {threadTitle(t, currentUserId)}
                            </span>
                            <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                              {formatListTime(t.lastMessageAt)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <KindBadge kind={t.kind} />
                            <p
                              className={cn(
                                "min-w-0 flex-1 truncate text-[13px]",
                                t.unread
                                  ? "font-medium text-foreground"
                                  : "text-muted-foreground"
                              )}
                            >
                              {t.preview || "No messages yet"}
                            </p>
                            {t.unread && <UnreadDot />}
                          </div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {compose === "menu" && (
          <div className="flex min-h-0 flex-1 flex-col bg-card">
            <p className="px-4 py-3 text-xs text-muted-foreground">
              Choose who you want to message
            </p>
            <button
              type="button"
              onClick={() => void openCompose("dm")}
              className={ROW_CLASS}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-200">
                <Users className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-medium">Internal</p>
                <p className="text-xs text-muted-foreground">Message a teammate</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => void openCompose("customer")}
              className={ROW_CLASS}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200">
                <Headphones className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-medium">Customer</p>
                <p className="text-xs text-muted-foreground">
                  Support chat with a portal customer
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => void openCompose("group")}
              className={ROW_CLASS}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-violet-500/20 text-violet-800 dark:text-violet-200">
                <UsersRound className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-medium">New group</p>
                <p className="text-xs text-muted-foreground">
                  Chat with multiple teammates
                </p>
              </div>
            </button>
          </div>
        )}

        {(compose === "dm" || compose === "customer" || compose === "group") && (
          <div className="flex min-h-0 flex-1 flex-col bg-card">
            <ChatSearchField
              id={peopleSearchId}
              value={peopleQuery}
              onChange={setPeopleQuery}
              placeholder={
                compose === "customer" ? "Filter customers…" : "Filter teammates…"
              }
              label={
                compose === "customer" ? "Filter customers" : "Filter teammates"
              }
            />

            {compose === "group" && (
              <div className="border-b border-border px-3 pb-3">
                <input
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder="Group name"
                  className={cn("w-full px-3 py-2", FIELD_CLASS)}
                />
                {pickUserIds.length > 0 && (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {pickUserIds.length} selected
                  </p>
                )}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">
              {compose === "dm" && (
                <>
                  <SectionLabel>
                    All teammates
                    {teammateList.length ? ` · ${teammateList.length}` : ""}
                  </SectionLabel>
                  {members.length === 0 && teammateList.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No other teammates in this organization yet.
                    </p>
                  )}
                  {members.length > 0 && teammateList.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      {peopleQuery
                        ? "No teammates match your filter."
                        : "No other teammates in this organization yet."}
                    </p>
                  )}
                  {teammateList.map((m) => {
                    const label = m.displayName || m.email || "Member";
                    return (
                      <button
                        key={m.userId}
                        type="button"
                        disabled={creating}
                        onClick={() => void startDm(m.userId)}
                        className={ROW_CLASS}
                      >
                        <ChatAvatar
                          label={initials(label)}
                          src={m.avatarUrl}
                          tone={avatarTone("person")}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium">{label}</p>
                          {m.email && (
                            <p className="truncate text-xs text-muted-foreground">
                              {m.email}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </>
              )}

              {compose === "customer" && (
                <>
                  <SectionLabel>
                    All customers
                    {customerList.length ? ` · ${customerList.length}` : ""}
                  </SectionLabel>
                  {loadingPeople && customers.length === 0 && <ThreadListSkeleton />}
                  {!loadingPeople && customerList.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      {customers.length === 0
                        ? "No customers registered yet."
                        : "No customers match your filter."}
                    </p>
                  )}
                  {customerList.map((c) => {
                    const linked = !!c.userId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={creating}
                        onClick={() => {
                          if (!linked) {
                            setError(
                              "This customer has no portal login yet. Invite them from Organization → Customers."
                            );
                            return;
                          }
                          void startCustomer(c.id);
                        }}
                        className={ROW_CLASS}
                      >
                        <ChatAvatar
                          label={initials(c.customerName, "C")}
                          src={c.avatarUrl}
                          tone={avatarTone("customer")}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium">
                            {c.customerName}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {c.email}
                            {!linked ? " · No portal login" : ""}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </>
              )}

              {compose === "group" && (
                <>
                  <SectionLabel>Add teammates</SectionLabel>
                  {teammateList.length === 0 && (
                    <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No teammates available.
                    </p>
                  )}
                  {teammateList.map((m) => {
                    const label = m.displayName || m.email || "Member";
                    const checked = pickUserIds.includes(m.userId);
                    return (
                      <button
                        key={m.userId}
                        type="button"
                        aria-pressed={checked}
                        onClick={() =>
                          setPickUserIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== m.userId)
                              : [...prev, m.userId]
                          )
                        }
                        className={ROW_CLASS}
                      >
                        <ChatAvatar
                          label={initials(label)}
                          src={m.avatarUrl}
                          tone={avatarTone("person")}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-medium">{label}</p>
                          {m.email && m.displayName && (
                            <p className="truncate text-xs text-muted-foreground">
                              {m.email}
                            </p>
                          )}
                        </div>
                        <span
                          className={cn(
                            "flex h-6 w-6 items-center justify-center rounded-full border",
                            checked
                              ? "border-primary bg-primary/15 text-primary"
                              : "border-border bg-background text-transparent"
                          )}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {compose === "group" && (
              <div className="shrink-0 border-t border-border p-3">
                <Button
                  type="button"
                  className="w-full rounded-xl"
                  loading={creating}
                  loadingText="Creating…"
                  disabled={creating || !groupTitle.trim() || pickUserIds.length < 1}
                  onClick={() => void createGroup()}
                >
                  Create group
                </Button>
              </div>
            )}
          </div>
        )}

        {inThread && (
          <div className="flex min-h-0 flex-1 flex-col bg-muted">
            <div
              ref={transcript}
              className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-3"
            >
              {messagesLoading && messages.length === 0 && (
                <div className="space-y-2 py-4" aria-busy="true" aria-label="Loading messages">
                  <div className="h-10 w-2/3 rounded-2xl bg-card motion-safe:animate-pulse motion-reduce:animate-none" />
                  <div className="ml-auto h-10 w-1/2 rounded-2xl bg-card motion-safe:animate-pulse motion-reduce:animate-none" />
                </div>
              )}
              {!messagesLoading && messages.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Say hello — messages appear here.
                </p>
              )}
              {messages.map((m) => {
                const mine = m.authorUserId === currentUserId;
                return (
                  <div
                    key={m.id}
                    className={cn("flex", mine ? "justify-end" : "justify-start")}
                  >
                    <div
                      className={cn(
                        "max-w-[82%] px-3 py-2 text-[14px] leading-snug",
                        mine
                          ? "rounded-2xl rounded-br-md bg-primary/15 text-foreground"
                          : "rounded-2xl rounded-bl-md border border-border bg-card text-foreground"
                      )}
                    >
                      {!mine && (
                        <p className="mb-0.5 text-xs font-semibold text-primary">
                          {m.displayName || "Member"}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      <p className="mt-0.5 text-right text-xs tabular-nums text-muted-foreground">
                        {formatBubbleTime(m.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              className="shrink-0 border-t border-border bg-card p-3"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <label htmlFor={inputId} className="sr-only">
                Message
              </label>
              <div className="flex items-end gap-2">
                <textarea
                  ref={composerRef}
                  id={inputId}
                  value={draft}
                  rows={1}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (activeId) drafts.current[activeId] = e.target.value;
                    grow(e.target);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  maxLength={4000}
                  placeholder="Type a message"
                  className={cn(
                    "max-h-[120px] min-h-[44px] min-w-0 flex-1 resize-none overflow-y-auto px-3.5 py-2.5",
                    FIELD_CLASS
                  )}
                />
                <Button
                  type="submit"
                  size="icon"
                  className="h-11 w-11 shrink-0 rounded-xl"
                  disabled={!draft.trim() || sending}
                  aria-label="Send"
                >
                  {sending ? (
                    <LoadingSpinner size="sm" />
                  ) : (
                    <SendHorizontal className="h-5 w-5" />
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}
      </div>
    </>
  );
}
