"use client";

/**
 * Org Messages host — people chat FAB + hub.
 * Does not replace dashboard HomeAssistant.
 */

import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isOrgChatEnabled } from "@/lib/chat/feature-flag";
import { useAssistantChromeHidden } from "@/lib/assistant/use-chrome-hidden";
import { hasSeenChatTip, markChatTipSeen } from "@/lib/chat/fab-position";
import ChatFab from "@/components/chat/ChatFab";
import ChatHubPanel from "@/components/chat/ChatHubPanel";
import { cn } from "@/lib/utils";
import { API } from "@/lib/api-paths";
import {
  OPEN_CHAT_THREAD_EVENT,
  type OpenChatThreadDetail,
} from "@/lib/chat/open-chat-event";
import type { InboxThread } from "@/lib/chat/types";

interface FloatingChatHostProps {
  mode: "staff" | "portal";
  orgId?: string | null;
  userId: string;
}

interface MemberOption {
  userId: string;
  displayName: string | null;
  email?: string | null;
  avatarUrl?: string | null;
}

const UNREAD_POLL_MS = 30_000;

export default function FloatingChatHost(props: FloatingChatHostProps) {
  if (!isOrgChatEnabled()) return null;
  return (
    <Suspense fallback={null}>
      <FloatingChatHostInner {...props} />
    </Suspense>
  );
}

function FloatingChatHostInner({ mode, orgId, userId }: FloatingChatHostProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const panelId = useId();
  const chromeHidden = useAssistantChromeHidden();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [unread, setUnread] = useState(0);
  const [canCreate, setCanCreate] = useState(false);
  const [resolvedOrgId, setResolvedOrgId] = useState<string | null>(
    orgId ?? null
  );
  const [portalOrgIds, setPortalOrgIds] = useState<string[] | null>(null);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [bootstrappedThreads, setBootstrappedThreads] = useState<InboxThread[]>([]);
  const [showTip, setShowTip] = useState(false);
  const [externalLaunch, setExternalLaunch] = useState<
    (OpenChatThreadDetail & { nonce: number }) | null
  >(null);

  const membersLoadedFor = useRef<string | null>(null);
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  });

  const initialThreadId = searchParams.get("chat");
  const effectiveOrgId = orgId || resolvedOrgId;
  /** Staff needs an org workspace; portal always has context. */
  const hasOrgContext = mode === "portal" || !!effectiveOrgId;
  /** False during SSR/hydration — matches the old post-mount effects. */
  const isClient = useHydrated();

  // Close on navigation; open when ?chat= points at a thread.
  const urlThreadId = isClient ? initialThreadId : null;
  const [prevPathname, setPrevPathname] = useState<string | null>(null);
  const [prevUrlThreadId, setPrevUrlThreadId] = useState<string | null>(null);
  if (prevPathname !== pathname || prevUrlThreadId !== urlThreadId) {
    const pathChanged = prevPathname !== pathname;
    const threadChanged = prevUrlThreadId !== urlThreadId;
    setPrevPathname(pathname);
    setPrevUrlThreadId(urlThreadId);
    if (threadChanged && urlThreadId) setOpen(true);
    else if (pathChanged) setOpen(false);
  }

  // First-run tip on the dashboard (checked once per pathname/mode, client only).
  const tipKey = isClient ? `${mode}|${pathname}` : null;
  const [tipCheckedFor, setTipCheckedFor] = useState<string | null>(null);
  if (tipKey !== null && tipCheckedFor !== tipKey) {
    setTipCheckedFor(tipKey);
    if (mode === "staff" && pathname === "/dashboard" && !hasSeenChatTip()) {
      setShowTip(true);
    }
  }

  useEffect(() => {
    function mq() {
      setMobile(window.matchMedia("(max-width: 639px)").matches);
    }
    mq();
    window.addEventListener("resize", mq);
    return () => window.removeEventListener("resize", mq);
  }, []);

  // One unread request at a time: a slow server must not pile up overlapping polls.
  const unreadInFlight = useRef(false);
  const refreshUnread = useCallback(async () => {
    if (unreadInFlight.current) return;
    unreadInFlight.current = true;
    try {
      const qs = new URLSearchParams();
      if (mode === "portal") qs.set("portal", "1");
      else if (effectiveOrgId) qs.set("orgId", effectiveOrgId);
      const q = qs.toString();
      const res = await fetch(`/api/chat/unread${q ? `?${q}` : ""}`);
      if (!res.ok) return;
      const data = (await res.json()) as { count?: number };
      const next = data.count ?? 0;
      setUnread((prev) => (prev === next ? prev : next));
    } catch {
      /* ignore */
    } finally {
      unreadInFlight.current = false;
    }
  }, [mode, effectiveOrgId]);

  // Bootstrap org context — AbortController-safe under Strict Mode remounts
  useEffect(() => {
    const ac = new AbortController();

    (async () => {
      try {
        const qs = new URLSearchParams();
        if (orgId) qs.set("orgId", orgId);
        if (mode === "portal") qs.set("portal", "1");
        const q = qs.toString();
        const res = await fetch(`/api/chat/threads${q ? `?${q}` : ""}`, {
          signal: ac.signal,
        });
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as {
          meta?: {
            canCreate?: boolean;
            activeOrgId?: string | null;
            portalOrgIds?: string[];
          };
          threads?: InboxThread[];
        };
        // Portal bootstrap: meta.activeOrgId from API; fall back to first inbox thread.
        const active =
          data.meta?.activeOrgId ??
          data.threads?.[0]?.orgId ??
          orgId ??
          null;
        setResolvedOrgId((prev) => (prev === active ? prev : active));
        if (mode === "portal") {
          const ids = data.meta?.portalOrgIds?.length
            ? data.meta.portalOrgIds
            : active
              ? [active]
              : [];
          setPortalOrgIds(ids);
        }
        setCanCreate(!!data.meta?.canCreate && mode === "staff");
        const nextThreads = data.threads ?? [];
        setBootstrappedThreads(nextThreads);
        setUnread(nextThreads.filter((t) => t.unread).length);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    })();

    return () => ac.abort();
  }, [mode, orgId]);

  useEffect(() => {
    // Bootstrap GET /api/chat/threads already populates unread on mount.
    // Poll every 30s while closed & visible, and catch up on tab visibility.
    const t = window.setInterval(() => {
      if (!openRef.current && document.visibilityState === "visible") void refreshUnread();
    }, UNREAD_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && !openRef.current) void refreshUnread();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshUnread]);

  const loadMembers = useCallback(
    async (force = false) => {
      const oid = orgId || resolvedOrgId;
      if (!oid || mode === "portal") return true;
      if (!force && membersLoadedFor.current === oid) return true;
      try {
        const res = await fetch(`${API.ORG_MEMBERS(oid)}?perPage=100`);
        if (!res.ok) {
          setMembersError("Couldn’t load teammates. Try again.");
          return false;
        }
        const data = (await res.json()) as {
          members?: Array<{
            userId: string;
            displayName?: string | null;
            email?: string | null;
            avatarUrl?: string | null;
          }>;
        };
        const next = (data.members ?? []).map((m) => ({
          userId: m.userId,
          displayName: m.displayName ?? null,
          email: m.email,
          avatarUrl: m.avatarUrl ?? null,
        }));
        membersLoadedFor.current = oid;
        setMembersError(null);
        setMembers((prev) => (membersEqual(prev, next) ? prev : next));
        return true;
      } catch {
        setMembersError("Couldn’t load teammates. Try again.");
        return false;
      }
    },
    [orgId, resolvedOrgId, mode]
  );

  useEffect(() => {
    if (mode !== "staff" || !effectiveOrgId || !canCreate) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadMembers only sets state after its fetch resolves
    void loadMembers(false);
  }, [mode, effectiveOrgId, canCreate, loadMembers]);

  useEffect(() => {
    if (mode !== "staff") return;
    function onOpenChatThread(e: Event) {
      const detail = (e as CustomEvent<OpenChatThreadDetail>).detail;
      if (!detail?.threadId) return;
      setExternalLaunch({
        threadId: detail.threadId,
        draft: detail.draft,
        nonce: Date.now(),
      });
      setOpen(true);
      markChatTipSeen();
      setShowTip(false);
    }
    window.addEventListener(OPEN_CHAT_THREAD_EVENT, onOpenChatThread);
    return () => {
      window.removeEventListener(OPEN_CHAT_THREAD_EVENT, onOpenChatThread);
    };
  }, [mode]);

  const handleOpen = useCallback(() => {
    setOpen(true);
    markChatTipSeen();
    setShowTip(false);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
    setExternalLaunch(null);
    if (searchParams.get("chat")) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("chat");
      const q = next.toString();
      router.replace(q ? `${pathname}?${q}` : pathname);
    }
    void refreshUnread();
  }, [router, pathname, searchParams, refreshUnread]);

  const handleUnreadChange = useCallback((count: number) => {
    setUnread((prev) => (prev === count ? prev : count));
  }, []);

  const handleActiveThreadOrgChange = useCallback(
    (threadOrgId: string | null) => {
      if (mode !== "portal" || !threadOrgId) return;
      setResolvedOrgId((prev) => (prev === threadOrgId ? prev : threadOrgId));
    },
    [mode]
  );

  return (
    <>
      {showTip && !chromeHidden && !open && hasOrgContext && (
        <div
          className={cn(
            "pointer-events-none fixed bottom-[152px] right-5 z-[100] max-w-[220px]",
            "rounded-xl border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-[var(--elevation-2)]"
          )}
          role="status"
        >
          Messages is here — chat with teammates and customers.
        </div>
      )}
      <ChatFab
        open={open}
        onOpen={handleOpen}
        panelId={panelId}
        hidden={chromeHidden || open}
        unread={unread}
      />
      <ChatHubPanel
        id={panelId}
        open={open && !chromeHidden}
        mobile={mobile}
        onClose={handleClose}
        orgId={effectiveOrgId}
        canCreate={canCreate && hasOrgContext}
        isPortal={mode === "portal"}
        currentUserId={userId}
        initialThreadId={initialThreadId}
        externalLaunch={externalLaunch}
        members={members}
        onNeedMembers={loadMembers}
        membersError={membersError}
        onUnreadChange={handleUnreadChange}
        onActiveThreadOrgChange={
          mode === "portal" ? handleActiveThreadOrgChange : undefined
        }
        portalOrgIds={mode === "portal" ? portalOrgIds : null}
        initialThreads={bootstrappedThreads}
        noOrg={!hasOrgContext && mode === "staff"}
      />
    </>
  );
}

function membersEqual(a: MemberOption[], b: MemberOption[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i]!.userId !== b[i]!.userId ||
      a[i]!.displayName !== b[i]!.displayName ||
      a[i]!.email !== b[i]!.email ||
      a[i]!.avatarUrl !== b[i]!.avatarUrl
    ) {
      return false;
    }
  }
  return true;
}
