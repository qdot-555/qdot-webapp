"use client";

/**
 * Messages hub: searchable chat list, contact pickers for Internal
 * (teammates) and Customer (portal-linked), bubble transcript.
 */

import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useHydrated } from "@/lib/use-hydrated";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Headphones,
  Inbox,
  MessageCircle,
  MoreVertical,
  PanelRight,
  Plus,
  Search,
  SendHorizontal,
  Trash2,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";
import type { ChatKind, InboxThread, MessageDelivery } from "@/lib/chat/types";
import {
  DELETED_MESSAGE_LABEL,
  deliveryTooltip,
  MAX_MESSAGES_PAGE,
  MAX_RECEIPT_IDS,
  MAX_THREADS,
  presenceLabel,
  presenceStatus,
  visibleInboxThreads,
} from "@/lib/chat/rules";
import { CHAT_VIEW_LABEL } from "@/lib/chat/view-mode";
import { useOrgChatPresence } from "@/lib/chat/use-org-chat-presence";
import { useOrgChatRealtime } from "@/lib/chat/use-org-chat-realtime";
import {
  ChatAvatar,
  ChatEmptyState,
  ChatLoader,
  ChatSearchField,
  DatePill,
  DestinationCard,
  FIELD_CLASS,
  FilterChip,
  KindBadge,
  ROW_CLASS,
  SectionLabel,
  ThreadListSkeleton,
  UnreadDot,
  ViewModeSwitch,
  avatarTone,
  chatFrameClass,
  initials,
  kindMeta,
  readChatViewMode,
  safePhotoUrl,
  writeChatViewMode,
  type ChatViewMode,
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
  avatarUrl?: string | null;
  deletedAt?: string | null;
  delivery?: MessageDelivery | null;
}

interface SearchMessageHit {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: string;
  displayName: string | null;
  avatarUrl?: string | null;
}

type ScrollIntent =
  | null
  | "instant"
  | "smooth"
  | { preserveTop: { scrollHeight: number; scrollTop: number } }
  | { focusMessageId: string };

function renderHighlightedText(text: string, query: string) {
  const needle = query.trim();
  if (!needle) return text;
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerNeedle, cursor);
  if (matchIdx === -1) return text;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      nodes.push(text.slice(cursor, matchIdx));
    }
    const end = matchIdx + needle.length;
    nodes.push(
      <mark
        key={matchIdx}
        className="rounded bg-amber-300/70 px-0.5 text-inherit dark:bg-amber-400/40"
      >
        {text.slice(matchIdx, end)}
      </mark>
    );
    cursor = end;
    matchIdx = lowerText.indexOf(lowerNeedle, cursor);
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

type InboxTab = "active" | "archived";
type ConfirmKind = null | "hide" | "archive" | "unarchive" | { deleteMessage: string };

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
  /** External launch request (e.g. from customer credentials dialog) to open a thread with a draft. */
  externalLaunch?: { threadId: string; draft?: string; nonce: number } | null;
  /** Bootstrapped active inbox threads from host so opening the hub is instant. */
  initialThreads?: InboxThread[];
  members: MemberOption[];
  /** Stable — load teammates only when compose needs them / cache miss. */
  onNeedMembers: (force?: boolean) => Promise<boolean>;
  membersError?: string | null;
  onUnreadChange?: (count: number) => void;
  /** Personal workspace — show switch-org empty state. */
  noOrg?: boolean;
  /** Portal multi-org: notify host when the open thread's org changes. */
  onActiveThreadOrgChange?: (orgId: string | null) => void;
  /** Portal: all linked org ids for inbox Realtime (staff uses orgId alone). */
  portalOrgIds?: string[] | null;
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

function DeliveryTicks({
  sentAt,
  delivery,
}: {
  sentAt: string;
  delivery?: MessageDelivery | null;
}) {
  if (!delivery) return null;
  const status = delivery.status;
  const title = deliveryTooltip({
    sentAt,
    deliveredAt: delivery.deliveredAt ?? null,
    readAt: delivery.readAt ?? null,
    formatTime: formatBubbleTime,
  });
  const Icon = status === "sent" ? Check : CheckCheck;
  const read = status === "read";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex items-center",
            read ? "text-sky-300" : "opacity-80"
          )}
          aria-label={
            status === "read"
              ? "Read"
              : status === "delivered"
                ? "Delivered"
                : "Sent"
          }
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
        </span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        className="whitespace-pre-line text-left text-xs"
      >
        {title}
      </TooltipContent>
    </Tooltip>
  );
}

function formatDayPill(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const label = d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
  if (sameDay) return `Today, ${label}`;
  return label;
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function peerOnline(
  thread: InboxThread,
  currentUserId: string,
  onlineUserIds: ReadonlySet<string>
): boolean {
  return thread.participants.some(
    (p) => p.userId !== currentUserId && onlineUserIds.has(p.userId)
  );
}

function peerPresence(
  thread: InboxThread,
  currentUserId: string,
  onlineUserIds: ReadonlySet<string>,
  ready: boolean
) {
  return presenceStatus(
    ready,
    peerOnline(thread, currentUserId, onlineUserIds)
  );
}

const MAX_BOX_HEIGHT = 120;

function grow(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`;
}

function confirmCopy(
  confirm: Exclude<ConfirmKind, null>,
  isPortal: boolean
): { title: string; body: string; action: string; destructive: boolean } {
  if (confirm === "archive") {
    return {
      title: "Archive chat",
      body: isPortal
        ? "Archive this chat? You can find it under Archived. Your team will still have this conversation."
        : "Archive this chat? You can find it under Archived. The other person still has it.",
      action: "Archive",
      destructive: false,
    };
  }
  if (confirm === "unarchive") {
    return {
      title: "Unarchive chat",
      body: "Move this chat back to your inbox?",
      action: "Unarchive",
      destructive: false,
    };
  }
  if (confirm === "hide") {
    return {
      title: "Remove from inbox",
      body: isPortal
        ? "Remove from your inbox only. Your team will still have this conversation. You may not find it again."
        : "Remove from your inbox only. The other person still has it. You may not find it again.",
      action: "Remove",
      destructive: true,
    };
  }
  return {
    title: "Delete message",
    body: "Everyone will see “Message deleted.” This cannot be undone.",
    action: "Delete",
    destructive: true,
  };
}

/**
 * Fallback only when Supabase Realtime is not SUBSCRIBED.
 * While live, history comes from REST once and updates from the socket.
 */
const SOCKET_FALLBACK_POLL_MS = 30_000;

function bumpThreadPreview(
  list: InboxThread[],
  threadId: string,
  preview: string,
  createdAt: string
): InboxThread[] {
  const i = list.findIndex((t) => t.id === threadId);
  if (i < 0) return list;
  const next = [...list];
  const [item] = next.splice(i, 1);
  next.unshift({
    ...item!,
    preview,
    lastMessageAt: createdAt,
    unread: false,
  });
  return next;
}

function clearThreadUnread(
  list: InboxThread[],
  threadId: string
): InboxThread[] {
  let changed = false;
  const next = list.map((t) => {
    if (t.id !== threadId || !t.unread) return t;
    changed = true;
    return { ...t, unread: false };
  });
  return changed ? next : list;
}

function clearUnreadInKindMap(
  map: Partial<Record<ChatKind, InboxThread[]>>,
  threadId: string
): Partial<Record<ChatKind, InboxThread[]>> {
  let changed = false;
  const next: Partial<Record<ChatKind, InboxThread[]>> = {};
  for (const kind of Object.keys(map) as ChatKind[]) {
    const list = map[kind];
    if (!list) continue;
    const cleared = clearThreadUnread(list, threadId);
    next[kind] = cleared;
    if (cleared !== list) changed = true;
  }
  return changed ? next : map;
}

function patchThreadPreview(
  list: InboxThread[],
  threadId: string,
  preview: string
): InboxThread[] {
  let changed = false;
  const next = list.map((t) => {
    if (t.id !== threadId || t.preview === preview) return t;
    changed = true;
    return { ...t, preview };
  });
  return changed ? next : list;
}

function patchPreviewInKindMap(
  map: Partial<Record<ChatKind, InboxThread[]>>,
  threadId: string,
  preview: string
): Partial<Record<ChatKind, InboxThread[]>> {
  let changed = false;
  const next: Partial<Record<ChatKind, InboxThread[]>> = {};
  for (const kind of Object.keys(map) as ChatKind[]) {
    const list = map[kind];
    if (!list) continue;
    const patched = patchThreadPreview(list, threadId, preview);
    next[kind] = patched;
    if (patched !== list) changed = true;
  }
  return changed ? next : map;
}

function mergeMessages(prev: MessageRow[], next: MessageRow[]): MessageRow[] {
  const ids = new Set(next.map((m) => m.id));
  const extras = prev.filter((m) => !ids.has(m.id));
  const merged = extras.length === 0 ? next : [...next, ...extras];
  if (extras.length > 0) {
    merged.sort((a, b) => {
      const byTime = a.createdAt.localeCompare(b.createdAt);
      return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
    });
  }
  return sameMessages(prev, merged) ? prev : merged;
}

function sameDelivery(
  a: MessageDelivery | null | undefined,
  b: MessageDelivery | null | undefined
): boolean {
  return (
    a?.status === b?.status &&
    a?.readAt === b?.readAt &&
    a?.deliveredAt === b?.deliveredAt
  );
}

/** Patch delivery ticks onto rows by id (for messages outside the newest page). */
function applyDeliveries(
  rows: MessageRow[],
  deliveries: Record<string, MessageDelivery | null> | undefined
): MessageRow[] {
  if (!deliveries) return rows;
  let changed = false;
  const next = rows.map((m) => {
    if (!(m.id in deliveries)) return m;
    const d = deliveries[m.id] ?? null;
    if (sameDelivery(m.delivery, d)) return m;
    changed = true;
    return { ...m, delivery: d };
  });
  return changed ? next : rows;
}

/** Patch body/deletedAt for held rows outside the newest page (peer tombstones). */
function applyHydrations(
  rows: MessageRow[],
  hydrations:
    | Record<string, { body: string; deletedAt: string | null }>
    | undefined
): MessageRow[] {
  if (!hydrations) return rows;
  let changed = false;
  const next = rows.map((m) => {
    const h = hydrations[m.id];
    if (!h) return m;
    if (m.body === h.body && m.deletedAt === h.deletedAt) return m;
    changed = true;
    return { ...m, body: h.body, deletedAt: h.deletedAt };
  });
  return changed ? next : rows;
}

function heldHydrateIds(rows: MessageRow[]): string[] {
  if (rows.length <= MAX_MESSAGES_PAGE) return [];
  const olderCount = rows.length - MAX_MESSAGES_PAGE;
  const ids: string[] = [];
  for (let i = 0; i < olderCount; i++) {
    const id = rows[i]!.id;
    if (id.startsWith("optimistic-")) continue;
    ids.push(id);
    if (ids.length >= MAX_RECEIPT_IDS) break;
  }
  return ids;
}

/** Own-message ids that may sit outside the newest page and still need ticks. */
function ownReceiptIds(
  rows: MessageRow[],
  userId: string,
  pageIds?: Set<string>
): string[] {
  const ids: string[] = [];
  for (const m of rows) {
    if (m.authorUserId !== userId) continue;
    if (m.id.startsWith("optimistic-")) continue;
    if (pageIds?.has(m.id)) continue;
    if (m.delivery?.status === "read") continue;
    ids.push(m.id);
    if (ids.length >= MAX_RECEIPT_IDS) break;
  }
  return ids;
}

function sameMessages(a: MessageRow[], b: MessageRow[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i]!.id !== b[i]!.id ||
      a[i]!.body !== b[i]!.body ||
      a[i]!.deletedAt !== b[i]!.deletedAt ||
      !sameDelivery(a[i]!.delivery, b[i]!.delivery)
    ) {
      return false;
    }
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
  externalLaunch,
  initialThreads,
  members,
  onNeedMembers,
  membersError = null,
  onUnreadChange,
  noOrg = false,
  onActiveThreadOrgChange,
  portalOrgIds = null,
}: ChatHubPanelProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [inboxTab, setInboxTab] = useState<InboxTab>("active");
  const [confirm, setConfirm] = useState<ConfirmKind>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [activeThreads, setActiveThreads] = useState<InboxThread[]>(
    () => initialThreads ?? []
  );
  const [archivedThreads, setArchivedThreads] = useState<InboxThread[]>([]);
  const [kindLists, setKindLists] = useState<{
    active: Partial<Record<ChatKind, InboxThread[]>>;
    archived: Partial<Record<ChatKind, InboxThread[]>>;
  }>({ active: {}, archived: {} });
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
  const [showDetails, setShowDetails] = useState(true);
  const [viewMode, setViewMode] = useState<ChatViewMode>("expanded");
  const [modeLabel, setModeLabel] = useState<string | null>(null);
  const [bannerHidden, setBannerHidden] = useState(false);
  const [switchingTitle, setSwitchingTitle] = useState<string | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [unseenBelowCount, setUnseenBelowCount] = useState(0);
  const [detachedFromLatest, setDetachedFromLatest] = useState(false);
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [threadSearchResults, setThreadSearchResults] = useState<SearchMessageHit[]>([]);
  const [threadSearchLoading, setThreadSearchLoading] = useState(false);
  const [threadSearchIndex, setThreadSearchIndex] = useState(0);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const modeTimer = useRef<number | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const threadSearchInputRef = useRef<HTMLInputElement>(null);
  const threadSearchAbort = useRef<AbortController | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const drafts = useRef<Record<string, string>>({});
  const messagesCache = useRef<Record<string, MessageRow[]>>({});
  const customersLoadedFor = useRef<string | null>(null);
  const inboxAbort = useRef<AbortController | null>(null);
  const messagesAbort = useRef<AbortController | null>(null);
  const messagesPendingSilent = useRef<string | null>(null);
  const inboxPendingSilent = useRef(false);
  const activeIdRef = useRef<string | null>(null);
  const messagesRef = useRef<MessageRow[]>([]);
  const openRef = useRef(open);
  const isAtBottomRef = useRef(true);
  const detachedFromLatestRef = useRef(false);
  const scrollIntentRef = useRef<ScrollIntent>(null);
  const loadInboxRef = useRef<(opts?: { silent?: boolean }) => Promise<void>>(
    async () => undefined
  );
  const loadMessagesRef = useRef<
    (
      threadId: string,
      opts?: { initial?: boolean; silent?: boolean }
    ) => Promise<void>
  >(async () => undefined);
  const inboxSignalTimer = useRef<number | null>(null);
  const threadSignalTimer = useRef<number | null>(null);
  const onUnreadChangeRef = useRef(onUnreadChange);
  useLayoutEffect(() => {
    onUnreadChangeRef.current = onUnreadChange;
    activeIdRef.current = activeId;
    messagesRef.current = messages;
    openRef.current = open;
    detachedFromLatestRef.current = detachedFromLatest;
  });
  // Seed activeThreads from host bootstrap once when it resolves before open.
  const [seededFromHost, setSeededFromHost] = useState(false);
  if (!seededFromHost && initialThreads?.length && activeThreads.length === 0) {
    setSeededFromHost(true);
    setActiveThreads(initialThreads);
  }
  const inputId = useId();
  const searchId = useId();
  const threadSearchId = useId();
  const peopleSearchId = useId();
  const titleId = useId();

  const loadInbox = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent && inboxAbort.current) {
        inboxPendingSilent.current = true;
        return;
      }
      if (!opts?.silent) {
        inboxPendingSilent.current = false;
        inboxAbort.current?.abort();
      } else {
        inboxAbort.current?.abort();
      }
      const ac = new AbortController();
      inboxAbort.current = ac;
      const tab = inboxTab;
      if (!opts?.silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (orgId && !isPortal) qs.set("orgId", orgId);
        if (isPortal) qs.set("portal", "1");
        if (tab === "archived") qs.set("archived", "1");
        const res = await fetch(`/api/chat/threads?${qs}`, { signal: ac.signal });
        if (ac.signal.aborted) return;
        if (res.status === 401) {
          if (!opts?.silent) setError("Your session expired. Sign in again.");
          return;
        }
        if (!res.ok) throw new Error("Failed to load");
        const data = (await res.json()) as { threads?: InboxThread[] };
        if (ac.signal.aborted || inboxAbort.current !== ac) return;
        const next = data.threads ?? [];
        // Kind-filtered caches go stale when the all-inbox list refreshes.
        setKindLists({ active: {}, archived: {} });
        if (tab === "archived") {
          setArchivedThreads(next);
          // FAB unread must stay accurate even while viewing Archived.
          try {
            const uqs = new URLSearchParams();
            if (isPortal) uqs.set("portal", "1");
            else if (orgId) uqs.set("orgId", orgId);
            const uq = uqs.toString();
            const ures = await fetch(`/api/chat/unread${uq ? `?${uq}` : ""}`, {
              signal: ac.signal,
            });
            if (ures.ok && !ac.signal.aborted) {
              const udata = (await ures.json()) as { count?: number };
              onUnreadChangeRef.current?.(udata.count ?? 0);
            }
          } catch {
            /* keep previous badge */
          }
        } else {
          setActiveThreads(next);
          onUnreadChangeRef.current?.(next.filter((t) => t.unread).length);
        }
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        if (!opts?.silent) setError("Couldn’t load messages");
      } finally {
        if (inboxAbort.current === ac) {
          inboxAbort.current = null;
          const pending = inboxPendingSilent.current;
          if (pending) {
            inboxPendingSilent.current = false;
            void loadInboxRef.current({ silent: true });
          }
        }
        if (!opts?.silent && inboxAbort.current === null) setLoading(false);
      }
    },
    [orgId, isPortal, inboxTab]
  );

  const loadKindInbox = useCallback(
    async (kind: ChatKind, tab: InboxTab) => {
      try {
        const qs = new URLSearchParams();
        if (orgId && !isPortal) qs.set("orgId", orgId);
        if (isPortal) qs.set("portal", "1");
        if (tab === "archived") qs.set("archived", "1");
        qs.set("kind", kind);
        const res = await fetch(`/api/chat/threads?${qs}`);
        if (!res.ok) return;
        const data = (await res.json()) as { threads?: InboxThread[] };
        const next = data.threads ?? [];
        setKindLists((prev) => ({
          ...prev,
          [tab]: { ...prev[tab], [kind]: next },
        }));
      } catch {
        /* keep the client-filtered fallback */
      }
    },
    [orgId, isPortal]
  );

  const markLocalThreadRead = useCallback((threadId: string) => {
    setActiveThreads((prev) => {
      const next = clearThreadUnread(prev, threadId);
      if (next !== prev) {
        onUnreadChangeRef.current?.(next.filter((t) => t.unread).length);
      }
      return next;
    });
    setArchivedThreads((prev) => clearThreadUnread(prev, threadId));
    setKindLists((prev) => {
      const active = clearUnreadInKindMap(prev.active, threadId);
      const archived = clearUnreadInKindMap(prev.archived, threadId);
      if (active === prev.active && archived === prev.archived) return prev;
      return { active, archived };
    });
  }, []);

  const refreshInbox = useCallback(() => {
    if (inboxSignalTimer.current) window.clearTimeout(inboxSignalTimer.current);
    inboxSignalTimer.current = window.setTimeout(() => {
      inboxSignalTimer.current = null;
      void loadInboxRef.current({ silent: true });
    }, 400);
  }, []);

  const refreshThread = useCallback(() => {
    const threadId = activeIdRef.current;
    if (!threadId) return;
    if (threadSignalTimer.current) window.clearTimeout(threadSignalTimer.current);
    threadSignalTimer.current = window.setTimeout(() => {
      threadSignalTimer.current = null;
      if (activeIdRef.current !== threadId) return;
      void loadMessagesRef.current(threadId, { silent: true });
    }, 400);
  }, []);

  const loadMessages = useCallback(async (
    threadId: string,
    opts?: { initial?: boolean; silent?: boolean }
  ) => {
    // Silent polls must not abort in-flight work — a 2s poll was canceling
    // ~2s message loads (HAR: net::ERR_ABORTED storm).
    if (opts?.silent && messagesAbort.current) {
      messagesPendingSilent.current = threadId;
      return;
    }
    if (!opts?.silent) {
      messagesPendingSilent.current = null;
      messagesAbort.current?.abort();
    }
    const ac = new AbortController();
    messagesAbort.current = ac;
    const stillOpen =
      openRef.current && activeIdRef.current === threadId;
    // markRead on every silent Realtime refresh re-bumped threads.updatedAt
    // → inbox socket → refetch → ~2s request storm. Only mark on open;
    // live inbound is handled after merge via POST /read when needed.
    const shouldMarkRead = stillOpen && !!opts?.initial;
    try {
      const qs = new URLSearchParams();
      if (shouldMarkRead) qs.set("markRead", "1");
      const held =
        messagesCache.current[threadId] ??
        (activeIdRef.current === threadId ? messagesRef.current : []);
      const prevIds = new Set(held.map((m) => m.id));
      const receiptIds = ownReceiptIds(held, currentUserId);
      if (receiptIds.length > 0) qs.set("receiptIds", receiptIds.join(","));
      const hydrateIds = heldHydrateIds(held);
      if (hydrateIds.length > 0) qs.set("hydrateIds", hydrateIds.join(","));
      const q = qs.toString();
      const res = await fetch(
        `/api/chat/threads/${threadId}/messages${q ? `?${q}` : ""}`,
        { signal: ac.signal }
      );
      if (res.status === 401) {
        if (opts?.initial) setError("Your session expired. Sign in again.");
        return;
      }
      if (!res.ok) {
        if (opts?.initial) setError("Couldn’t load this chat");
        return;
      }
      const data = (await res.json()) as {
        messages?: MessageRow[];
        hasMore?: boolean;
        deliveries?: Record<string, MessageDelivery | null>;
        hydrations?: Record<string, { body: string; deletedAt: string | null }>;
        thread?: { archived?: boolean };
      };
      if (ac.signal.aborted || messagesAbort.current !== ac) return;
      if (activeIdRef.current !== threadId) {
        if (shouldMarkRead) {
          markLocalThreadRead(threadId);
        }
        return;
      }
      const next = data.messages ?? [];
      const newInboundCount = next.filter(
        (m) =>
          m.authorUserId !== currentUserId &&
          !prevIds.has(m.id) &&
          !m.deletedAt
      ).length;
      const hasNewMessages = next.some((m) => !prevIds.has(m.id));

      // While viewing an older search-result window, keep latest cache warm
      // without clobbering the user's position in history.
      if (detachedFromLatestRef.current && opts?.silent) {
        const cached = messagesCache.current[threadId] ?? [];
        messagesCache.current[threadId] = applyHydrations(
          applyDeliveries(mergeMessages(cached, next), data.deliveries),
          data.hydrations
        );
        if (newInboundCount > 0) {
          setUnseenBelowCount((c) => c + newInboundCount);
        }
      } else {
        if (opts?.initial) {
          scrollIntentRef.current = "instant";
        } else if (hasNewMessages) {
          if (isAtBottomRef.current) {
            scrollIntentRef.current = "smooth";
          } else if (newInboundCount > 0) {
            setUnseenBelowCount((c) => c + newInboundCount);
          }
        }
        setMessages((prev) => {
          // Bail inside updater — activeId can change between check and commit.
          if (activeIdRef.current !== threadId) return prev;
          const merged = applyHydrations(
            applyDeliveries(mergeMessages(prev, next), data.deliveries),
            data.hydrations
          );
          messagesCache.current[threadId] = merged;
          return merged;
        });
      }
      // Silent refresh only covers the newest page — don't clobber hasMore
      // after the user loaded earlier pages (extras in merge).
      if (!opts?.silent && activeIdRef.current === threadId) {
        setHasMore(!!data.hasMore);
        setDetachedFromLatest(false);
      }
      if (shouldMarkRead) {
        markLocalThreadRead(threadId);
      } else if (opts?.silent && stillOpen) {
        if (newInboundCount > 0) {
          markLocalThreadRead(threadId);
          void fetch(`/api/chat/threads/${threadId}/read`, {
            method: "POST",
          }).catch(() => undefined);
        }
      }
      if (data.thread?.archived && inboxTab !== "archived") {
        setInboxTab("archived");
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    } finally {
      if (messagesAbort.current === ac) {
        messagesAbort.current = null;
        setMessagesLoading(false);
        const pending = messagesPendingSilent.current;
        if (pending && activeIdRef.current === pending) {
          messagesPendingSilent.current = null;
          void loadMessagesRef.current(pending, { silent: true });
        } else if (pending) {
          messagesPendingSilent.current = null;
        }
      }
    }
  }, [currentUserId, inboxTab, markLocalThreadRead]);

  useLayoutEffect(() => {
    loadInboxRef.current = loadInbox;
    loadMessagesRef.current = loadMessages;
  });

  const loadCustomers = useCallback(async (force = false) => {
    if (!orgId) return;
    if (!force && customersLoadedFor.current === orgId) return;
    setLoadingPeople(true);
    try {
      const res = await fetch(`/api/chat/customers?orgId=${orgId}`);
      if (!res.ok) {
        setError("Couldn’t load customers. Try again.");
        return;
      }
      const data = (await res.json()) as { customers?: CustomerOption[] };
      setCustomers(data.customers ?? []);
      customersLoadedFor.current = orgId;
    } catch {
      setError("Couldn’t load customers. Try again.");
    } finally {
      setLoadingPeople(false);
    }
  }, [orgId]);

  const { threadLive, inboxLive } = useOrgChatRealtime({
    enabled: open && !noOrg,
    threadId: activeId,
    orgId,
    orgIds: isPortal ? portalOrgIds : orgId ? [orgId] : null,
    onThreadSignal: refreshThread,
    onInboxSignal: refreshInbox,
  });
  const live = threadLive || inboxLive;

  const { onlineUserIds, ready: presenceReady } = useOrgChatPresence({
    enabled: open && !noOrg,
    orgId,
    userId: currentUserId,
    portal: isPortal,
  });

  const tabThreads = inboxTab === "archived" ? archivedThreads : activeThreads;
  const threads =
    filter === "all"
      ? tabThreads
      : (kindLists[inboxTab][filter] ??
        visibleInboxThreads(tabThreads, inboxTab, filter));

  // History: one REST load on open (silent if already hydrated from host).
  // Live updates: Realtime socket. Poll only if the socket is down (fallback).
  useEffect(() => {
    if (!open || noOrg) return;
    const hasWarmList =
      inboxTab === "archived"
        ? archivedThreads.length > 0
        : activeThreads.length > 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- REST fetch on open; loadInbox flags loading only when list is empty
    void loadInbox({ silent: hasWarmList });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run when open/org/tab changes, not on every list update
  }, [open, loadInbox, noOrg]);

  useEffect(() => {
    if (!open || noOrg) return;
    function onFocus() {
      void loadInboxRef.current({ silent: true });
    }
    window.addEventListener("focus", onFocus);
    if (inboxLive) {
      return () => window.removeEventListener("focus", onFocus);
    }
    const t = window.setInterval(
      () => void loadInboxRef.current({ silent: true }),
      SOCKET_FALLBACK_POLL_MS
    );
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [open, noOrg, inboxLive]);

  // Only fetch kind-specific inbox if the full inbox hit MAX_THREADS truncation;
  // otherwise client-side filtering over tabThreads is already complete & instant.
  useEffect(() => {
    if (!open || noOrg || filter === "all") return;
    if (tabThreads.length < MAX_THREADS) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadKindInbox only sets state after its fetch resolves
    void loadKindInbox(filter, inboxTab);
  }, [open, noOrg, filter, inboxTab, tabThreads.length, loadKindInbox]);

  useEffect(() => {
    if (initialThreadId && open) {
      markLocalThreadRead(initialThreadId);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deep link initialization; loadMessages handles markRead=1
      setCompose(null);
      setPeopleQuery("");
      setConfirm(null);
      const cached = messagesCache.current[initialThreadId];
      if (cached?.length) {
        setMessages(cached);
        setMessagesLoading(false);
      } else {
        setMessages([]);
        setMessagesLoading(true);
      }
      setHasMore(false);
      setDetachedFromLatest(false);
      setUnseenBelowCount(0);
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      scrollIntentRef.current = "instant";
      setDraft(drafts.current[initialThreadId] ?? "");
      setActiveId(initialThreadId);
    }
  }, [initialThreadId, open, markLocalThreadRead]);

  useEffect(() => {
    if (!open || !externalLaunch?.threadId) return;
    const { threadId, draft: launchDraft } = externalLaunch;
    markLocalThreadRead(threadId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- external launch opens thread with optional draft
    setCompose(null);
    setPeopleQuery("");
    setConfirm(null);
    setError(null);
    if (typeof launchDraft === "string" && launchDraft.length > 0) {
      drafts.current[threadId] = launchDraft;
      setDraft(launchDraft);
    } else {
      setDraft(drafts.current[threadId] ?? "");
    }
    const cached = messagesCache.current[threadId];
    if (cached?.length) {
      setMessages(cached);
      setMessagesLoading(false);
    } else {
      setMessages([]);
      setMessagesLoading(true);
    }
    setHasMore(false);
    setDetachedFromLatest(false);
    setUnseenBelowCount(0);
    isAtBottomRef.current = true;
    setIsAtBottom(true);
    scrollIntentRef.current = "instant";
    setActiveId(threadId);
    void loadInboxRef.current({ silent: true });

    const focusTimer = window.setTimeout(() => {
      const box = composerRef.current;
      if (!box) return;
      box.focus();
      grow(box);
      const len = box.value.length;
      box.setSelectionRange(len, len);
    }, 60);
    return () => window.clearTimeout(focusTimer);
  }, [externalLaunch, open, markLocalThreadRead]);

  // Recorded transcript from REST when opening/switching a thread.
  // Keep cached messages on screen so reopen doesn't flash empty.
  useEffect(() => {
    if (!open || !activeId) return;
    const threadId = activeId;
    const cached = messagesCache.current[threadId];
    scrollIntentRef.current = "instant";
    isAtBottomRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronize UI state on thread switch
    setIsAtBottom(true);
    setUnseenBelowCount(0);
    setDetachedFromLatest(false);
    setThreadSearchOpen(false);
    setThreadSearchQuery("");
    setThreadSearchResults([]);
    setThreadSearchIndex(0);
    setHighlightedMessageId(null);
    threadSearchAbort.current?.abort();
    if (cached?.length) {
      setMessages(cached);
      setMessagesLoading(false);
    } else {
      setMessagesLoading(true);
      setMessages([]);
    }
    setDraft(drafts.current[threadId] ?? "");
    void loadMessagesRef.current(threadId, { initial: true });
  }, [open, activeId]);

  // While Realtime is subscribed, new messages arrive via socket → REST refetch.
  // Poll only as a safety net when the socket is not live.
  useEffect(() => {
    if (!open || !activeId) return;
    const threadId = activeId;
    function onFocus() {
      void loadMessagesRef.current(threadId, { silent: true });
    }
    window.addEventListener("focus", onFocus);
    if (threadLive) {
      return () => window.removeEventListener("focus", onFocus);
    }
    const t = window.setInterval(
      () => void loadMessagesRef.current(threadId, { silent: true }),
      SOCKET_FALLBACK_POLL_MS
    );
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [open, activeId, threadLive]);

  useEffect(() => {
    if (threadSignalTimer.current) {
      window.clearTimeout(threadSignalTimer.current);
      threadSignalTimer.current = null;
    }
    messagesPendingSilent.current = null;
  }, [activeId]);

  useEffect(() => {
    return () => {
      if (inboxSignalTimer.current) window.clearTimeout(inboxSignalTimer.current);
      if (threadSignalTimer.current) window.clearTimeout(threadSignalTimer.current);
      threadSearchAbort.current?.abort();
    };
  }, []);

  // Debounced server-backed search across all old messages in the active thread.
  useEffect(() => {
    threadSearchAbort.current?.abort();
    if (!threadSearchOpen || !activeId) return;
    const q = threadSearchQuery.trim();
    if (!q) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset search results when query clears
      setThreadSearchResults([]);
      setThreadSearchLoading(false);
      setThreadSearchIndex(0);
      setHighlightedMessageId(null);
      return;
    }
    setThreadSearchLoading(true);
    const ac = new AbortController();
    threadSearchAbort.current = ac;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/chat/threads/${activeId}/messages?q=${encodeURIComponent(q)}`,
          { signal: ac.signal }
        );
        if (ac.signal.aborted) return;
        if (!res.ok) {
          setThreadSearchResults([]);
          return;
        }
        const data = (await res.json()) as { results?: SearchMessageHit[] };
        if (ac.signal.aborted) return;
        setThreadSearchResults(data.results ?? []);
        setThreadSearchIndex(0);
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setThreadSearchResults([]);
        }
      } finally {
        if (!ac.signal.aborted) {
          setThreadSearchLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [threadSearchOpen, threadSearchQuery, activeId]);

  // Execute scroll intent synchronously after DOM commit so newly sent/received
  // messages are always in view and loading earlier history never jumps.
  useLayoutEffect(() => {
    const el = transcript.current;
    const intent = scrollIntentRef.current;
    if (!el || !intent) return;
    scrollIntentRef.current = null;

    if (intent === "instant") {
      el.scrollTop = el.scrollHeight;
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      return;
    }
    if (intent === "smooth") {
      if (typeof el.scrollTo === "function") {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      return;
    }
    if ("preserveTop" in intent) {
      const delta = el.scrollHeight - intent.preserveTop.scrollHeight;
      el.scrollTop = intent.preserveTop.scrollTop + delta;
      return;
    }
    if ("focusMessageId" in intent) {
      const target = Array.from(
        el.querySelectorAll<HTMLElement>("[data-message-id]")
      ).find((node) => node.dataset.messageId === intent.focusMessageId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [messages, activeId, open]);

  useEffect(() => {
    if (!open || confirm) return;
    const t = window.setTimeout(() => {
      if (threadSearchOpen) {
        threadSearchInputRef.current?.focus();
      } else if (activeId && !compose) {
        composerRef.current?.focus();
        grow(composerRef.current);
      } else {
        panelRef.current
          ?.querySelector<HTMLElement>("input, textarea")
          ?.focus();
      }
    }, 50);
    return () => window.clearTimeout(t);
  }, [open, activeId, compose, confirm, threadSearchOpen]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (confirm) {
        setConfirm(null);
        return;
      }
      if (threadSearchOpen) {
        setThreadSearchOpen(false);
        setThreadSearchQuery("");
        setThreadSearchResults([]);
        setHighlightedMessageId(null);
        return;
      }
      if (activeId || compose) {
        messagesAbort.current?.abort();
        setActiveId(null);
        setCompose(null);
        setMessages([]);
        setHasMore(false);
        setMessagesLoading(false);
        setPeopleQuery("");
      } else {
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, activeId, compose, confirm, threadSearchOpen]);

  useEffect(() => {
    if (!open || confirm || !panelRef.current) return;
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
  }, [open, activeId, compose, confirm]);

  // Restore the saved view mode once on the client (localStorage; not during SSR/hydration).
  const isClient = useHydrated();
  const [viewModeRestored, setViewModeRestored] = useState(false);
  if (isClient && !viewModeRestored) {
    setViewModeRestored(true);
    setViewMode(readChatViewMode());
  }

  useEffect(() => {
    return () => {
      if (modeTimer.current) window.clearTimeout(modeTimer.current);
    };
  }, []);

  const [prevMessagesLoading, setPrevMessagesLoading] = useState(messagesLoading);
  if (prevMessagesLoading !== messagesLoading) {
    setPrevMessagesLoading(messagesLoading);
    if (!messagesLoading) setSwitchingTitle(null);
  }

  const [prevBannerKey, setPrevBannerKey] = useState({ modeLabel, switchingTitle });
  if (
    prevBannerKey.modeLabel !== modeLabel ||
    prevBannerKey.switchingTitle !== switchingTitle
  ) {
    setPrevBannerKey({ modeLabel, switchingTitle });
    setBannerHidden(false);
  }

  useEffect(() => {
    if (!open) return;
    if (!mobile && viewMode === "compact") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, mobile, viewMode]);

  const activeThread = useMemo(() => {
    const pools = [
      activeThreads,
      archivedThreads,
      ...Object.values(kindLists.active),
      ...Object.values(kindLists.archived),
    ];
    for (const list of pools) {
      const found = list?.find((t) => t.id === activeId);
      if (found) return found;
    }
    return null;
  }, [activeThreads, archivedThreads, kindLists, activeId]);

  useEffect(() => {
    onActiveThreadOrgChange?.(activeThread?.orgId ?? null);
  }, [activeThread?.orgId, onActiveThreadOrgChange]);

  const filteredThreads = useMemo(() => {
    const scoped = visibleInboxThreads(threads, inboxTab, filter);
    const q = listQuery.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter((t) => {
      const title = threadTitle(t, currentUserId).toLowerCase();
      const preview = (t.preview || "").toLowerCase();
      return title.includes(q) || preview.includes(q);
    });
  }, [threads, listQuery, currentUserId, inboxTab, filter]);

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

  const messageGroups = useMemo(() => {
    const groups: { key: string; label: string; items: MessageRow[] }[] = [];
    for (const m of messages) {
      const key = dayKey(m.createdAt);
      const last = groups[groups.length - 1];
      if (!last || last.key !== key) {
        groups.push({ key, label: formatDayPill(m.createdAt), items: [m] });
      } else {
        last.items.push(m);
      }
    }
    return groups;
  }, [messages]);

  function handleTranscriptScroll() {
    const el = transcript.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 96;
    isAtBottomRef.current = near;
    setIsAtBottom((prev) => (prev === near ? prev : near));
    if (near && !detachedFromLatestRef.current) {
      setUnseenBelowCount(0);
    }
  }

  function jumpToLatest() {
    const threadId = activeId;
    setUnseenBelowCount(0);
    setHighlightedMessageId(null);
    if (detachedFromLatest && threadId) {
      setDetachedFromLatest(false);
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      scrollIntentRef.current = "instant";
      const cached = messagesCache.current[threadId];
      if (cached?.length) {
        setMessages(cached);
        void loadMessages(threadId, { silent: true });
      } else {
        void loadMessages(threadId, { initial: true });
      }
      return;
    }
    const el = transcript.current;
    if (el) {
      if (typeof el.scrollTo === "function") {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    }
    isAtBottomRef.current = true;
    setIsAtBottom(true);
  }

  function closeThreadSearch() {
    threadSearchAbort.current?.abort();
    setThreadSearchOpen(false);
    setThreadSearchQuery("");
    setThreadSearchResults([]);
    setThreadSearchLoading(false);
    setThreadSearchIndex(0);
    setHighlightedMessageId(null);
  }

  async function jumpToSearchResult(hit: SearchMessageHit, index: number) {
    const threadId = activeId;
    if (!threadId) return;
    setThreadSearchIndex(index);
    setHighlightedMessageId(hit.id);

    // Fast path: message is already loaded in the current transcript.
    if (messagesRef.current.some((m) => m.id === hit.id)) {
      const target = transcript.current
        ? Array.from(
            transcript.current.querySelectorAll<HTMLElement>("[data-message-id]")
          ).find((node) => node.dataset.messageId === hit.id)
        : undefined;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }

    // Older message outside loaded window: load a window centered around it.
    setMessagesLoading(true);
    try {
      const res = await fetch(
        `/api/chat/threads/${threadId}/messages?around=${encodeURIComponent(hit.id)}`
      );
      if (!res.ok || activeIdRef.current !== threadId) return;
      const data = (await res.json()) as {
        messages?: MessageRow[];
        hasMore?: boolean;
        hasNewer?: boolean;
      };
      if (activeIdRef.current !== threadId) return;
      const aroundRows = data.messages ?? [];
      scrollIntentRef.current = { focusMessageId: hit.id };
      setMessages(aroundRows);
      setHasMore(!!data.hasMore);
      const isDetached = !!data.hasNewer;
      setDetachedFromLatest(isDetached);
      if (isDetached) {
        isAtBottomRef.current = false;
        setIsAtBottom(false);
      }
    } finally {
      if (activeIdRef.current === threadId) {
        setMessagesLoading(false);
      }
    }
  }

  function stepSearchResult(delta: -1 | 1) {
    if (threadSearchResults.length === 0) return;
    const nextIdx =
      (threadSearchIndex + delta + threadSearchResults.length) %
      threadSearchResults.length;
    const hit = threadSearchResults[nextIdx];
    if (hit) void jumpToSearchResult(hit, nextIdx);
  }

  function bumpAllThreadPreviews(
    threadId: string,
    preview: string,
    createdAt: string
  ) {
    setActiveThreads((prev) =>
      bumpThreadPreview(prev, threadId, preview, createdAt)
    );
    setArchivedThreads((prev) =>
      bumpThreadPreview(prev, threadId, preview, createdAt)
    );
    setKindLists((prev) => ({
      active: {
        dm: prev.active.dm
          ? bumpThreadPreview(prev.active.dm, threadId, preview, createdAt)
          : prev.active.dm,
        group: prev.active.group
          ? bumpThreadPreview(prev.active.group, threadId, preview, createdAt)
          : prev.active.group,
        customer: prev.active.customer
          ? bumpThreadPreview(prev.active.customer, threadId, preview, createdAt)
          : prev.active.customer,
      },
      archived: {
        dm: prev.archived.dm
          ? bumpThreadPreview(prev.archived.dm, threadId, preview, createdAt)
          : prev.archived.dm,
        group: prev.archived.group
          ? bumpThreadPreview(prev.archived.group, threadId, preview, createdAt)
          : prev.archived.group,
        customer: prev.archived.customer
          ? bumpThreadPreview(prev.archived.customer, threadId, preview, createdAt)
          : prev.archived.customer,
      },
    }));
  }

  async function send() {
    if (!activeId || !draft.trim() || sending) return;
    const threadId = activeId;
    const body = draft.trim();
    const optimisticId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();
    const me =
      threads.find((t) => t.id === threadId)?.participants.find(
        (p) => p.userId === currentUserId
      ) ?? members.find((m) => m.userId === currentUserId);
    const optimisticRow: MessageRow = {
      id: optimisticId,
      authorUserId: currentUserId,
      body,
      createdAt: nowIso,
      deletedAt: null,
      displayName: me?.displayName ?? null,
      avatarUrl: me?.avatarUrl ?? undefined,
      delivery: { status: "sent", deliveredAt: null, readAt: null },
    };

    // Optimistic UI: clear input, append message, and scroll straight into view immediately.
    setSending(true);
    setError(null);
    setDraft("");
    drafts.current[threadId] = "";
    if (composerRef.current) {
      composerRef.current.style.height = "auto";
    }
    isAtBottomRef.current = true;
    setIsAtBottom(true);
    setUnseenBelowCount(0);
    scrollIntentRef.current = "instant";

    const wasDetached = detachedFromLatestRef.current;
    if (wasDetached) {
      setDetachedFromLatest(false);
    }
    setMessages((prev) => {
      if (activeIdRef.current !== threadId) return prev;
      const base = wasDetached ? (messagesCache.current[threadId] ?? []) : prev;
      const next = [...base, optimisticRow];
      messagesCache.current[threadId] = next;
      return next;
    });
    bumpAllThreadPreviews(threadId, body, nowIso);

    try {
      const res = await fetch(`/api/chat/threads/${threadId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (res.status === 401) {
        setError("Your session expired. Sign in again.");
        throw new Error("unauthorized");
      }
      if (!res.ok) throw new Error("send failed");
      const data = (await res.json()) as {
        message?: {
          id: string;
          authorUserId: string;
          body: string;
          createdAt: string;
          deletedAt?: string | null;
          delivery?: MessageDelivery | null;
        };
      };
      if (data.message) {
        const row: MessageRow = {
          id: data.message.id,
          authorUserId: data.message.authorUserId,
          body: data.message.body,
          createdAt: data.message.createdAt,
          deletedAt: data.message.deletedAt ?? null,
          displayName: me?.displayName ?? null,
          avatarUrl: me?.avatarUrl ?? undefined,
          delivery: data.message.delivery ?? null,
        };
        setMessages((prev) => {
          if (activeIdRef.current !== threadId) return prev;
          const withoutOptimistic = prev.filter((m) => m.id !== optimisticId);
          const next = withoutOptimistic.some((m) => m.id === row.id)
            ? withoutOptimistic.map((m) => (m.id === row.id ? row : m))
            : [...withoutOptimistic, row];
          messagesCache.current[threadId] = next;
          return next;
        });
        bumpAllThreadPreviews(threadId, row.body, row.createdAt);
      } else {
        void loadMessages(threadId, { silent: true });
      }
    } catch (err) {
      // Roll back optimistic bubble and restore draft so the user never loses text.
      setMessages((prev) => {
        if (activeIdRef.current !== threadId) return prev;
        const next = prev.filter((m) => m.id !== optimisticId);
        messagesCache.current[threadId] = next;
        return next;
      });
      if (activeIdRef.current === threadId) {
        setDraft((cur) => (cur ? cur : body));
        drafts.current[threadId] = drafts.current[threadId] || body;
      }
      if ((err as Error).message !== "unauthorized") {
        setError("Couldn’t send");
      }
    } finally {
      setSending(false);
    }
  }

  function changeViewMode(next: ChatViewMode) {
    if (next === viewMode) return;
    setViewMode(next);
    writeChatViewMode(next);
    setModeLabel(`Switching view to ${CHAT_VIEW_LABEL[next]}…`);
    setBannerHidden(false);
    if (modeTimer.current) window.clearTimeout(modeTimer.current);
    modeTimer.current = window.setTimeout(() => setModeLabel(null), 700);
  }

  function openThread(threadId: string) {
    markLocalThreadRead(threadId);
    setCompose(null);
    setPeopleQuery("");
    setError(null);
    setConfirm(null);
    if (threadId !== activeId) {
      const cached = messagesCache.current[threadId];
      if (cached?.length) {
        setSwitchingTitle(null);
        setMessages(cached);
        setMessagesLoading(false);
      } else {
        const next =
          activeThreads.find((t) => t.id === threadId) ??
          archivedThreads.find((t) => t.id === threadId);
        setSwitchingTitle(next ? threadTitle(next, currentUserId) : "chat");
        setMessages([]);
        setMessagesLoading(true);
      }
      setHasMore(false);
      setDetachedFromLatest(false);
      setUnseenBelowCount(0);
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      scrollIntentRef.current = "instant";
      setDraft(drafts.current[threadId] ?? "");
    }
    setActiveId(threadId);
  }

  function openComposeMenu() {
    setCompose("menu");
    setPickUserIds([]);
    setGroupTitle("");
    setPeopleQuery("");
    setError(null);
    setConfirm(null);
  }

  async function openCompose(kind: ChatKind) {
    setCompose(kind);
    setPickUserIds([]);
    setGroupTitle("");
    setPeopleQuery("");
    setError(null);
    setConfirm(null);
    if (kind === "dm" || kind === "group") {
      const ok = await onNeedMembers(true);
      if (!ok) setError("Couldn’t load teammates. Try again.");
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
      await loadInbox({ silent: true });
      openThread(data.thread.id);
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
      await loadInbox({ silent: true });
      openThread(data.thread.id);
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
      await loadInbox({ silent: true });
      openThread(data.thread.id);
    } catch {
      setError("Couldn’t create group");
    } finally {
      setCreating(false);
    }
  }

  function goBack() {
    messagesAbort.current?.abort();
    closeThreadSearch();
    setActiveId(null);
    setCompose(null);
    setMessages([]);
    setHasMore(false);
    setDetachedFromLatest(false);
    setUnseenBelowCount(0);
    setMessagesLoading(false);
    setPeopleQuery("");
    setError(null);
    setConfirm(null);
    void loadInbox({ silent: true });
  }

  async function loadEarlier() {
    const first = messages[0];
    const threadId = activeId;
    if (!threadId || !first || loadingEarlier || !hasMore) return;
    setLoadingEarlier(true);
    try {
      const res = await fetch(
        `/api/chat/threads/${threadId}/messages?before=${first.id}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        messages?: MessageRow[];
        hasMore?: boolean;
      };
      if (activeIdRef.current !== threadId) return;
      const older = data.messages ?? [];
      if (older.length > 0 && transcript.current) {
        scrollIntentRef.current = {
          preserveTop: {
            scrollHeight: transcript.current.scrollHeight,
            scrollTop: transcript.current.scrollTop,
          },
        };
      }
      setMessages((prev) => {
        if (activeIdRef.current !== threadId) return prev;
        const seen = new Set(prev.map((m) => m.id));
        const next = [...older.filter((m) => !seen.has(m.id)), ...prev];
        if (!detachedFromLatestRef.current) {
          messagesCache.current[threadId] = next;
        }
        return next;
      });
      if (activeIdRef.current === threadId) {
        setHasMore(!!data.hasMore);
      }
    } finally {
      setLoadingEarlier(false);
    }
  }

  async function archiveThread(archived: boolean) {
    if (!activeId) return;
    const res = await fetch(`/api/chat/threads/${activeId}/archive`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ archived }),
    });
    if (!res.ok) {
      setError("Couldn’t update this chat");
      return;
    }
    setConfirm(null);
    if (activeId) {
      setActiveThreads((prev) => prev.filter((t) => t.id !== activeId));
      setArchivedThreads((prev) => prev.filter((t) => t.id !== activeId));
      setKindLists({ active: {}, archived: {} });
    }
    goBack();
  }

  async function hideThread() {
    if (!activeId) return;
    const threadId = activeId;
    const res = await fetch(`/api/chat/threads/${threadId}/hide`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hidden: true }),
    });
    if (!res.ok) {
      setError("Couldn’t remove this chat");
      return;
    }
    setConfirm(null);
    setActiveThreads((prev) => prev.filter((t) => t.id !== threadId));
    setArchivedThreads((prev) => prev.filter((t) => t.id !== threadId));
    setKindLists({ active: {}, archived: {} });
    goBack();
    toast("Removed from your inbox", {
      duration: 10_000,
      action: {
        label: "Undo",
        onClick: () => {
          void fetch(`/api/chat/threads/${threadId}/hide`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ hidden: false }),
          }).then(() => void loadInbox());
        },
      },
    });
  }

  async function deleteOwnMessage(messageId: string) {
    if (!activeId) return;
    const threadId = activeId;
    const latest = messages[messages.length - 1];
    const isLatest = latest?.id === messageId;
    setMessages((prev) => {
      const next = prev.map((m) =>
        m.id === messageId
          ? { ...m, deletedAt: new Date().toISOString(), body: "" }
          : m
      );
      messagesCache.current[threadId] = next;
      return next;
    });
    if (isLatest) {
      setActiveThreads((prev) =>
        patchThreadPreview(prev, threadId, DELETED_MESSAGE_LABEL)
      );
      setArchivedThreads((prev) =>
        patchThreadPreview(prev, threadId, DELETED_MESSAGE_LABEL)
      );
      setKindLists((prev) => ({
        active: patchPreviewInKindMap(
          prev.active,
          threadId,
          DELETED_MESSAGE_LABEL
        ),
        archived: patchPreviewInKindMap(
          prev.archived,
          threadId,
          DELETED_MESSAGE_LABEL
        ),
      }));
    }
    try {
      const res = await fetch(
        `/api/chat/threads/${threadId}/messages/${messageId}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("delete failed");
    } catch {
      setError("Couldn’t delete message");
      void loadMessages(threadId, { silent: true });
    }
  }

  function askConfirm(next: Exclude<ConfirmKind, null>) {
    window.setTimeout(() => setConfirm(next), 0);
  }

  function runConfirm() {
    const action = confirm;
    setConfirm(null);
    if (action === "archive") void archiveThread(true);
    else if (action === "unarchive") void archiveThread(false);
    else if (action === "hide") void hideThread();
    else if (action && typeof action === "object") {
      void deleteOwnMessage(action.deleteMessage);
    }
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
          presenceLabel(
            peerPresence(
              activeThread,
              currentUserId,
              onlineUserIds,
              presenceReady
            )
          ),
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
  const split = !mobile && viewMode !== "compact";
  const showRail = split || (!inThread && !inCompose);
  const peer = activeThread?.participants.find((p) => p.userId !== currentUserId);
  const transitionLabel = modeLabel
    ? modeLabel
    : switchingTitle
      ? `Switching to ${switchingTitle}…`
      : null;
  const showTransition = !!transitionLabel && !bannerHidden;
  const showBackdrop = mobile || viewMode === "expanded";
  const confirmPrompt = confirm ? confirmCopy(confirm, isPortal) : null;

  return (
    <>
      {showBackdrop && (
        <button
          type="button"
          aria-label="Close messages"
          className="fixed inset-0 z-[100] bg-black/50"
          onClick={() => {
            if (confirm) return;
            onClose();
          }}
        />
      )}
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-chat-hub="open"
        data-chat-view={viewMode}
        className={cn(
          "fixed z-[100] flex flex-col overflow-hidden border border-border bg-card text-card-foreground shadow-[var(--elevation-3)]",
          "motion-safe:transition-[width,height,inset,border-radius] motion-safe:duration-300 motion-safe:ease-out",
          "motion-reduce:animate-none",
          chatFrameClass(viewMode, mobile)
        )}
      >
        {mobile && (
          <div
            className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border"
            aria-hidden
          />
        )}
        <header className="flex shrink-0 items-center gap-2 border-b border-border/70 bg-card/80 px-3 py-2.5">
          {((inThread || inCompose) && !split) && (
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
          {inThread && activeThread && !split ? (
            <ChatAvatar
              label={threadAvatarLabel(activeThread, currentUserId)}
              src={threadAvatarSrc(activeThread, currentUserId)}
              tone={avatarTone(activeThread.kind)}
              size="sm"
              online={
                presenceReady &&
                peerOnline(activeThread, currentUserId, onlineUserIds)
              }
            />
          ) : (
            <span className="ml-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <MessageCircle className="h-4 w-4" aria-hidden />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="truncate font-[family-name:var(--font-display)] text-[15px] font-semibold leading-tight text-foreground"
            >
              {split && !inCompose ? "Messages" : headerTitle}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {split && !inCompose
                ? isPortal
                  ? "Support with your team"
                  : "Teammates and customers"
                : headerSubtitle}
            </p>
          </div>
          {split && canCreate && !isPortal && (
            <Button
              type="button"
              size="sm"
              className="rounded-full"
              onClick={openComposeMenu}
            >
              <Plus className="h-4 w-4" />
              New chat
            </Button>
          )}
          {inThread && !split && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "h-9 w-9 text-muted-foreground hover:text-foreground",
                threadSearchOpen && "bg-primary/10 text-primary hover:text-primary"
              )}
              aria-label="Search messages"
              aria-pressed={threadSearchOpen}
              title="Search messages"
              onClick={() => {
                if (threadSearchOpen) closeThreadSearch();
                else setThreadSearchOpen(true);
              }}
            >
              <Search className="h-4 w-4" />
            </Button>
          )}
          {inThread && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 text-muted-foreground hover:text-foreground"
                  aria-label="Chat actions"
                >
                  <MoreVertical className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[120] w-64">
                {inboxTab === "archived" ? (
                  <DropdownMenuItem onSelect={() => askConfirm("unarchive")}>
                    <Inbox className="h-4 w-4" />
                    Unarchive
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onSelect={() => askConfirm("archive")}>
                    <Archive className="h-4 w-4" />
                    {isPortal ? "Archive chat" : "Archive"}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => askConfirm("hide")}>
                  <Trash2 className="h-4 w-4" />
                  {isPortal ? "Remove from inbox" : "Remove from your inbox"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {inThread && split && viewMode === "fullscreen" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground"
              aria-label={showDetails ? "Hide contact details" : "Show contact details"}
              onClick={() => setShowDetails((v) => !v)}
            >
              <PanelRight className="h-4 w-4" />
            </Button>
          )}
          {!inThread && !inCompose && !split && canCreate && !isPortal && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-primary hover:bg-primary/10 hover:text-primary"
              aria-label="New chat"
              onClick={openComposeMenu}
            >
              <Plus className="h-5 w-5" />
            </Button>
          )}
          <ViewModeSwitch
            mode={viewMode}
            onChange={changeViewMode}
            labeled={split && !mobile}
          />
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

        {showTransition && transitionLabel && viewMode === "compact" && (
          <ChatLoader
            label={transitionLabel}
            onDismiss={messagesLoading ? undefined : () => setBannerHidden(true)}
          />
        )}

        {(error || membersError) && (
          <p
            role="alert"
            className="border-b border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {error || membersError}
          </p>
        )}

        {confirm && confirmPrompt && (
          <div
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="presentation"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              if (e.target === e.currentTarget) setConfirm(null);
            }}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={`${titleId}-confirm`}
              className="w-full max-w-sm rounded-xl border border-border bg-card p-5 text-card-foreground shadow-[var(--elevation-3)]"
            >
              <h3
                id={`${titleId}-confirm`}
                className="font-[family-name:var(--font-display)] text-base font-semibold"
              >
                {confirmPrompt.title}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {confirmPrompt.body}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirm(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant={confirmPrompt.destructive ? "destructive" : "default"}
                  onClick={runConfirm}
                >
                  {confirmPrompt.action}
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className={cn("flex min-h-0 flex-1", split ? "flex-row" : "flex-col")}>
        {showRail && (
          <div className={cn(
            "flex min-h-0 flex-col bg-card",
            split && "w-[300px] shrink-0 border-r border-border/70"
          )}>
            {noOrg ? (
              <ChatEmptyState
                title="Switch to an organization"
                body="Messages are for teammates and customers in an org workspace. Use the workspace switcher in the header."
              />
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Conversations
                    {filteredThreads.length > 0 ? ` · ${filteredThreads.length}` : ""}
                  </p>
                  <div
                    className="flex gap-1"
                    role="tablist"
                    aria-label="Inbox"
                  >
                    <FilterChip
                      active={inboxTab === "active"}
                      onClick={() => {
                        setInboxTab("active");
                        if (activeThreads.length === 0) setLoading(true);
                      }}
                    >
                      Inbox
                    </FilterChip>
                    <FilterChip
                      active={inboxTab === "archived"}
                      onClick={() => {
                        setInboxTab("archived");
                        if (archivedThreads.length === 0) setLoading(true);
                      }}
                    >
                      Archived
                    </FilterChip>
                  </div>
                </div>

                <ChatSearchField
                  id={searchId}
                  value={listQuery}
                  onChange={setListQuery}
                  label="Search chats"
                  placeholder="Search chats, people…"
                />
                {inboxTab === "archived" && (
                  <p className="px-3 pb-2 text-[11px] text-muted-foreground">
                    New messages stay here and show as unread. Archive does not
                    hide the chat from the other person.
                  </p>
                )}

                {!isPortal && inboxTab === "active" && (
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
                            : inboxTab === "archived"
                              ? isPortal
                                ? "No archived support chats"
                                : "No archived chats"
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
                          inboxTab === "archived"
                            ? isPortal
                              ? "Archive a support chat to tidy this list. Your team will still have it."
                              : "Archive to tidy your inbox. The other person still has it."
                            : isPortal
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
                        onClick={() => openThread(t.id)}
                        className={cn(
                          ROW_CLASS,
                          activeId === t.id && "bg-primary/10 ring-1 ring-primary/20",
                          t.unread &&
                            "bg-primary/10 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary relative"
                        )}
                      >
                        <ChatAvatar
                          label={threadAvatarLabel(t, currentUserId)}
                          src={threadAvatarSrc(t, currentUserId)}
                          tone={avatarTone(t.kind)}
                          online={
                            presenceReady &&
                            peerOnline(t, currentUserId, onlineUserIds)
                          }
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

        {(inCompose || inThread || split) && (
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background/30">
        {showTransition && transitionLabel && viewMode !== "compact" && (
          <ChatLoader variant="pill" label={transitionLabel} />
        )}
        {split && inThread && activeThread && (
          <div className="flex shrink-0 items-center gap-3 border-b border-border/70 px-4 py-3">
            <ChatAvatar
              label={threadAvatarLabel(activeThread, currentUserId)}
              src={threadAvatarSrc(activeThread, currentUserId)}
              tone={avatarTone(activeThread.kind)}
              size="md"
              online={
                presenceReady &&
                peerOnline(activeThread, currentUserId, onlineUserIds)
              }
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate font-[family-name:var(--font-display)] text-sm font-semibold">
                  {threadTitle(activeThread, currentUserId)}
                </p>
                <KindBadge kind={activeThread.kind} />
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {headerSubtitle}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={cn(
                "h-8 shrink-0 gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground",
                threadSearchOpen && "bg-primary/10 text-primary hover:text-primary"
              )}
              aria-label="Search messages"
              aria-pressed={threadSearchOpen}
              title="Search old messages in this chat"
              onClick={() => {
                if (threadSearchOpen) closeThreadSearch();
                else setThreadSearchOpen(true);
              }}
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
            </Button>
          </div>
        )}
        {split && !inThread && !inCompose && (
          <ChatEmptyState
            title="Select a conversation"
            body="Pick a chat from the inbox, or start a new one."
          />
        )}
        {compose === "menu" && (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6">
            <div className={cn(split && "mx-auto w-full max-w-lg")}>
            <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold">
              New conversation
            </h3>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              Choose who you want to message
            </p>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Select destination type
            </p>
            <div className="space-y-2">
              <DestinationCard
                icon={Users}
                tone="bg-emerald-500/15 text-emerald-700 dark:text-emerald-200"
                title="Internal"
                badge="Direct"
                body="Message a teammate"
                onClick={() => void openCompose("dm")}
              />
              <DestinationCard
                icon={Headphones}
                tone="bg-amber-500/15 text-amber-800 dark:text-amber-200"
                title="Customer"
                badge="Support"
                body="Support chat with a portal customer"
                onClick={() => void openCompose("customer")}
              />
              <DestinationCard
                icon={UsersRound}
                tone="bg-violet-500/15 text-violet-800 dark:text-violet-200"
                title="New group"
                badge="Channel"
                body="Chat with multiple teammates"
                onClick={() => void openCompose("group")}
              />
            </div>
            {teammateList.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Quick message
                </p>
                <div className="flex flex-wrap gap-3">
                  {teammateList.slice(0, 4).map((m) => {
                    const label = m.displayName || m.email || "Member";
                    return (
                      <button
                        key={m.userId}
                        type="button"
                        disabled={creating}
                        onClick={() => void startDm(m.userId)}
                        className="flex flex-col items-center gap-1.5"
                      >
                        <ChatAvatar
                          label={initials(label)}
                          src={m.avatarUrl}
                          tone={avatarTone("person")}
                          size="sm"
                          online={presenceReady && onlineUserIds.has(m.userId)}
                        />
                        <span className="max-w-16 truncate text-[10px] text-muted-foreground">
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            </div>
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
                          online={presenceReady && onlineUserIds.has(m.userId)}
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
                          online={
                            presenceReady &&
                            !!c.userId &&
                            onlineUserIds.has(c.userId)
                          }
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
                          online={presenceReady && onlineUserIds.has(m.userId)}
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
          <div className="flex min-h-0 flex-1 flex-col">
            {threadSearchOpen && (
              <div className="shrink-0 border-b border-border/70 bg-card/95 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <label htmlFor={threadSearchId} className="sr-only">
                    Search messages in this chat
                  </label>
                  <div
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/40",
                      FIELD_CLASS,
                      "focus-visible:ring-0"
                    )}
                  >
                    <Search
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <input
                      ref={threadSearchInputRef}
                      id={threadSearchId}
                      value={threadSearchQuery}
                      onChange={(e) => setThreadSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (threadSearchResults.length > 0) {
                            const hit =
                              threadSearchResults[threadSearchIndex] ??
                              threadSearchResults[0];
                            if (hit) {
                              void jumpToSearchResult(
                                hit,
                                threadSearchIndex < threadSearchResults.length
                                  ? threadSearchIndex
                                  : 0
                              );
                            }
                          }
                        }
                      }}
                      placeholder="Search old messages…"
                      className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
                    />
                    {threadSearchLoading && <LoadingSpinner size="sm" />}
                    {threadSearchQuery && !threadSearchLoading && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => {
                          setThreadSearchQuery("");
                          setThreadSearchResults([]);
                          setHighlightedMessageId(null);
                          threadSearchInputRef.current?.focus();
                        }}
                        className="rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {threadSearchQuery.trim().length > 0 && !threadSearchLoading && (
                    <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                      {threadSearchResults.length > 0
                        ? `${threadSearchIndex + 1} / ${threadSearchResults.length}`
                        : "0 matches"}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    aria-label="Older match"
                    title="Older match"
                    disabled={threadSearchResults.length === 0}
                    onClick={() => stepSearchResult(1)}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    aria-label="Newer match"
                    title="Newer match"
                    disabled={threadSearchResults.length === 0}
                    onClick={() => stepSearchResult(-1)}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                    aria-label="Close message search"
                    onClick={closeThreadSearch}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                {threadSearchQuery.trim().length > 0 &&
                  !threadSearchLoading &&
                  threadSearchResults.length > 0 && (
                    <ul
                      className="mt-2 max-h-40 space-y-1 overflow-y-auto overscroll-contain border-t border-border/60 pt-2"
                      aria-label="Search results"
                    >
                      {threadSearchResults.map((hit, idx) => {
                        const active =
                          highlightedMessageId === hit.id ||
                          idx === threadSearchIndex;
                        return (
                          <li key={hit.id}>
                            <button
                              type="button"
                              onClick={() => void jumpToSearchResult(hit, idx)}
                              className={cn(
                                "flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-accent/70",
                                active && "bg-primary/10 ring-1 ring-primary/25"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                <span className="truncate font-medium text-foreground">
                                  {hit.authorUserId === currentUserId
                                    ? "You"
                                    : hit.displayName || "Member"}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  {formatListTime(hit.createdAt)}
                                </span>
                              </div>
                              <p className="line-clamp-2 break-words text-xs text-muted-foreground">
                                {renderHighlightedText(
                                  hit.body,
                                  threadSearchQuery
                                )}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
              </div>
            )}

            <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={transcript}
              onScroll={handleTranscriptScroll}
              className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-4 py-4"
            >
              {hasMore && messages.length > 0 && (
                <div className="flex justify-center pb-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    loading={loadingEarlier}
                    onClick={() => void loadEarlier()}
                  >
                    Load earlier
                  </Button>
                </div>
              )}
              {messagesLoading && messages.length === 0 && (
                <div className="py-4" aria-busy="true" aria-label="Loading messages">
                  <ChatLoader variant="skeleton" label="Loading messages" />
                </div>
              )}
              {!messagesLoading && messages.length === 0 && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Say hello — messages appear here.
                </p>
              )}
              {messageGroups.map((group) => (
                <div key={group.key}>
                  <DatePill label={group.label} />
                  {group.items.map((m) => {
                    const mine = m.authorUserId === currentUserId;
                    const deleted = !!m.deletedAt;
                    const isOptimistic = m.id.startsWith("optimistic-");
                    const isHighlighted = highlightedMessageId === m.id;
                    return (
                      <div
                        key={m.id}
                        data-message-id={m.id}
                        className={cn(
                          "mb-3 flex items-end gap-2 rounded-2xl transition-colors",
                          mine ? "justify-end" : "justify-start",
                          isHighlighted && "bg-amber-400/15 p-1 ring-1 ring-amber-400/50"
                        )}
                      >
                        {!mine && (
                          <ChatAvatar
                            label={initials(m.displayName, "M")}
                            src={m.avatarUrl}
                            tone={avatarTone("person")}
                            size="sm"
                            online={presenceReady && onlineUserIds.has(m.authorUserId)}
                          />
                        )}
                        <div
                          className={cn(
                            "max-w-[78%] px-4 py-2.5 text-[14px] leading-relaxed shadow-sm",
                            mine
                              ? "rounded-2xl rounded-br-md bg-primary text-primary-foreground"
                              : "rounded-2xl rounded-bl-md border border-border/60 bg-card text-foreground"
                          )}
                        >
                          {!mine && (
                            <p className="mb-0.5 text-xs font-semibold text-muted-foreground">
                              {m.displayName || "Member"} · {formatBubbleTime(m.createdAt)}
                            </p>
                          )}
                          <p
                            className={cn(
                              "whitespace-pre-wrap break-words",
                              deleted && "italic opacity-80"
                            )}
                          >
                            {deleted
                              ? DELETED_MESSAGE_LABEL
                              : threadSearchOpen && threadSearchQuery.trim()
                                ? renderHighlightedText(m.body, threadSearchQuery)
                                : m.body}
                          </p>
                          {mine && (
                            <div
                              className={cn(
                                "mt-1 flex items-center justify-end gap-1.5 text-[11px]",
                                deleted ? "opacity-70" : "text-primary-foreground/80"
                              )}
                            >
                              {!deleted && !isOptimistic && (
                                <button
                                  type="button"
                                  className="rounded-md p-0.5 opacity-80 hover:bg-primary-foreground/15 hover:opacity-100"
                                  aria-label="Delete message"
                                  title="Delete message"
                                  onClick={() =>
                                    askConfirm({ deleteMessage: m.id })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <span className="tabular-nums">
                                {formatBubbleTime(m.createdAt)}
                              </span>
                              <DeliveryTicks
                                sentAt={m.createdAt}
                                delivery={m.delivery}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {(!isAtBottom || detachedFromLatest) && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={jumpToLatest}
                aria-label="Jump to latest messages"
                className="absolute bottom-3 right-4 z-20 h-8 gap-1.5 rounded-full border border-border/80 bg-card/95 px-3 text-xs font-medium text-foreground shadow-md backdrop-blur hover:bg-accent"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                {unseenBelowCount > 0
                  ? `${unseenBelowCount} new`
                  : "Latest"}
              </Button>
            )}
            </div>

            <form
              className="shrink-0 bg-transparent px-4 pb-3 pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <label htmlFor={inputId} className="sr-only">
                Message
              </label>
              <div
                className={cn(
                  "flex items-end gap-2 border border-border/70 bg-card px-2 py-1.5 shadow-sm",
                  FIELD_CLASS
                )}
              >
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
                  className="max-h-[120px] min-h-[40px] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
                />
                <Button
                  type="submit"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full"
                  disabled={!draft.trim() || sending}
                  aria-label="Send"
                >
                  {sending ? (
                    <LoadingSpinner size="sm" />
                  ) : (
                    <SendHorizontal className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <p className="mt-2 px-1 text-[11px] text-muted-foreground">
                Return to send · Shift+Return for a new line
              </p>
            </form>
          </div>
        )}
        </div>
        )}
        {split && viewMode === "fullscreen" && inThread && showDetails && activeThread && (
          <aside className="flex w-[260px] shrink-0 flex-col items-center overflow-y-auto border-l border-border/70 bg-card/50 px-5 py-6 text-center">
            <p className="mb-4 self-start text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Contact details
            </p>
            <ChatAvatar
              label={threadAvatarLabel(activeThread, currentUserId)}
              src={threadAvatarSrc(activeThread, currentUserId)}
              tone={avatarTone(activeThread.kind)}
              size="xl"
              online={
                presenceReady &&
                peerOnline(activeThread, currentUserId, onlineUserIds)
              }
            />
            <p className="mt-3 font-[family-name:var(--font-display)] text-sm font-semibold">
              {threadTitle(activeThread, currentUserId)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {peer?.displayName || kindMeta(activeThread.kind).label}
            </p>
            {presenceLabel(
              peerPresence(
                activeThread,
                currentUserId,
                onlineUserIds,
                presenceReady
              )
            ) && (
            <p
              className={cn(
                "mt-1 text-xs font-medium",
                peerOnline(activeThread, currentUserId, onlineUserIds)
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-muted-foreground"
              )}
            >
              {presenceLabel(
                peerPresence(
                  activeThread,
                  currentUserId,
                  onlineUserIds,
                  presenceReady
                )
              )}
            </p>
            )}
            <div className="mt-2">
              <KindBadge kind={activeThread.kind} />
            </div>
            <dl className="mt-6 w-full space-y-3 text-left text-xs">
              <div>
                <dt className="text-muted-foreground">People</dt>
                <dd className="mt-0.5 font-medium">
                  {activeThread.participants.length}
                </dd>
              </div>
              {live && (
                <div>
                  <dt className="text-muted-foreground">Connection</dt>
                  <dd className="mt-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                    Live
                  </dd>
                </div>
              )}
            </dl>
          </aside>
        )}
        </div>
      </div>
    </>
  );
}
