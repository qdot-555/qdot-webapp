"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ArchiveRestore, Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { HeaderIconButton } from "@/components/layout/HeaderToolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { resolveNotificationHref } from "@/lib/notifications/href";
import { cn } from "@/lib/utils";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  meta: Record<string, unknown> | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  archivedAt: string | null;
  createdAt: string;
};

type TimeBucket = "Today" | "Yesterday" | "This week" | "Older";

function getTimeBucket(createdAt: string): TimeBucket {
  const now = new Date();
  const created = new Date(createdAt);
  const diffMs = now.getTime() - created.getTime();
  const hours = diffMs / (1000 * 60 * 60);
  const days = hours / 24;

  if (hours < 24) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 7) return "This week";
  return "Older";
}

function groupByReadAndTime(items: Notification[]) {
  const unread = items.filter((n) => !n.readAt);
  const read = items.filter((n) => n.readAt);

  const bucketOrder: TimeBucket[] = ["Today", "Yesterday", "This week", "Older"];

  const group = (list: Notification[]) => {
    const byBucket: Record<TimeBucket, Notification[]> = {
      Today: [],
      Yesterday: [],
      "This week": [],
      Older: [],
    };
    for (const n of list) {
      const bucket = getTimeBucket(n.createdAt);
      byBucket[bucket].push(n);
    }
    return bucketOrder
      .filter((b) => byBucket[b].length > 0)
      .map((bucket) => ({ bucket, items: byBucket[bucket] }));
  };

  return { unread: group(unread), read: group(read) };
}

export default function NotificationBell() {
  const pathname = usePathname();
  const [activeNotifications, setActiveNotifications] = useState<Notification[]>([]);
  const [archivedNotifications, setArchivedNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  // Starts true: the mount effect below loads straight away.
  const [loading, setLoading] = useState(true);
  const [viewArchived, setViewArchived] = useState(false);
  const [hasOpenedDropdown, setHasOpenedDropdown] = useState(false);
  const [bulkAction, setBulkAction] = useState<"markRead" | "archive" | "unarchive" | null>(
    null
  );

  const fetchNotifications = useCallback(async (archived: boolean) => {
    const res = await fetch(`/api/notifications?archived=${archived}`);
    const data = await res.json();
    if (res.ok && data.ok) {
      return { list: data.notifications ?? [], unreadCount: data.unreadCount ?? 0 };
    }
    return { list: [], unreadCount: 0 };
  }, []);

  // Callers set `loading` to true before calling (initial state on mount,
  // the open transition below when the dropdown opens).
  const loadAll = useCallback(async () => {
    try {
      const [activeRes, archivedRes] = await Promise.all([
        fetchNotifications(false),
        fetchNotifications(true),
      ]);
      setActiveNotifications(activeRes.list);
      setArchivedNotifications(archivedRes.list);
      setUnreadCount(activeRes.unreadCount);
    } catch {
      setActiveNotifications([]);
      setArchivedNotifications([]);
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  }, [fetchNotifications]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadAll only sets state after its fetch resolves
    loadAll();
  }, [loadAll]);

  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setHasOpenedDropdown(true);
      setLoading(true);
    }
  }

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: loadAll only sets state after its fetch resolves
      loadAll();
    }
  }, [open, loadAll]);

  const markAsRead = async (id: string) => {
    try {
      await fetch(`/api/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readAt: new Date().toISOString() }),
      });
      setActiveNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, readAt: new Date().toISOString() } : n
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    if (bulkAction) return;
    setBulkAction("markRead");
    try {
      await fetch("/api/notifications/mark-read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      setActiveNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: new Date().toISOString() }))
      );
      setUnreadCount(0);
    } catch {
      // ignore
    } finally {
      setBulkAction(null);
    }
  };

  const archiveOne = async (id: string) => {
    try {
      await fetch(`/api/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archivedAt: true }),
      });
      const archived = activeNotifications.find((n) => n.id === id);
      if (archived) {
        setActiveNotifications((prev) => prev.filter((n) => n.id !== id));
        setArchivedNotifications((prev) =>
          [{ ...archived, archivedAt: new Date().toISOString() }, ...prev]
        );
        if (!archived.readAt) setUnreadCount((c) => Math.max(0, c - 1));
      }
    } catch {
      // ignore
    }
  };

  const archiveAll = async () => {
    if (bulkAction) return;
    setBulkAction("archive");
    try {
      await fetch("/api/notifications/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      setArchivedNotifications((prev) => [
        ...activeNotifications.map((n) => ({
          ...n,
          archivedAt: new Date().toISOString(),
        })),
        ...prev,
      ]);
      setActiveNotifications([]);
      setUnreadCount(0);
    } catch {
      // ignore
    } finally {
      setBulkAction(null);
    }
  };

  const unarchiveOne = async (id: string) => {
    try {
      await fetch(`/api/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archivedAt: false }),
      });
      const item = archivedNotifications.find((n) => n.id === id);
      if (item) {
        setArchivedNotifications((prev) => prev.filter((n) => n.id !== id));
        setActiveNotifications((prev) => [
          { ...item, archivedAt: null },
          ...prev,
        ]);
        if (!item.readAt) setUnreadCount((c) => c + 1);
      }
    } catch {
      // ignore
    }
  };

  const unarchiveAll = async () => {
    if (bulkAction) return;
    setBulkAction("unarchive");
    try {
      await fetch("/api/notifications/unarchive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      const restored = archivedNotifications.map((n) => ({
        ...n,
        archivedAt: null,
      }));
      setActiveNotifications((prev) => [...restored, ...prev]);
      setArchivedNotifications([]);
      setUnreadCount((c) => c + restored.filter((r) => !r.readAt).length);
    } catch {
      // ignore
    } finally {
      setBulkAction(null);
    }
  };

  const getLink = (n: Notification) =>
    resolveNotificationHref({
      type: n.type,
      entityType: n.entityType,
      entityId: n.entityId,
      meta: (n.meta ?? null) as Record<string, unknown> | null,
      recipientKind: pathname.startsWith("/portal") ? "customer" : "member",
    });

  const showAnimations = unreadCount > 0 && !hasOpenedDropdown;

  const groupedActive = useMemo(
    () => groupByReadAndTime(activeNotifications),
    [activeNotifications]
  );
  const groupedArchived = useMemo(
    () => groupByReadAndTime(archivedNotifications),
    [archivedNotifications]
  );

  const renderNotificationRow = (
    n: Notification,
    onArchive?: () => void,
    onUnarchive?: () => void
  ) => {
    const isEscalation = n.type === "task_escalation";
    return (
      <div
        key={n.id}
        className={cn(
          "group flex items-start gap-2 px-3 py-2 hover:bg-accent rounded-md transition-colors",
          !n.readAt && (isEscalation ? "bg-rose-500/10 border-l-2 border-l-rose-500" : "bg-primary/5"),
          isEscalation && n.readAt && "border-l-2 border-l-rose-500/40"
        )}
      >
        <Link
          href={getLink(n)}
          onClick={() => {
            if (!n.readAt) markAsRead(n.id);
            setOpen(false);
          }}
          className="flex-1 min-w-0 cursor-pointer"
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            {isEscalation && (
              <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold bg-rose-500/20 text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                Escalation
              </span>
            )}
            <p className={cn("text-sm font-medium leading-tight", isEscalation ? "text-rose-600 dark:text-rose-400 font-semibold" : "truncate")}>
              {n.title}
            </p>
          </div>
          {n.body && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">
              {n.body}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground/80 mt-1">
            {new Date(n.createdAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </Link>
        {onArchive && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.preventDefault();
              onArchive();
            }}
            aria-label="Archive"
          >
            <Archive className="h-3.5 w-3.5" />
          </Button>
        )}
        {onUnarchive && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.preventDefault();
              onUnarchive();
            }}
            aria-label="Unarchive"
          >
            <ArchiveRestore className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    );
  };

  const renderGroupedList = (
    grouped: { unread: { bucket: TimeBucket; items: Notification[] }[]; read: { bucket: TimeBucket; items: Notification[] }[] },
    isArchived: boolean
  ) => (
    <div className="space-y-4">
      {grouped.unread.length > 0 && (
        <div>
          <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
            UNREAD ({grouped.unread.reduce((s, g) => s + g.items.length, 0)})
          </div>
          {grouped.unread.map(({ bucket, items }) => (
            <div key={`unread-${bucket}`} className="mb-3">
              <div className="px-3 py-1 text-xs text-muted-foreground/80">{bucket}</div>
              {items.map((n) =>
                renderNotificationRow(
                  n,
                  isArchived ? undefined : () => archiveOne(n.id),
                  isArchived ? () => unarchiveOne(n.id) : undefined
                )
              )}
            </div>
          ))}
        </div>
      )}
      {grouped.read.length > 0 && (
        <div>
          <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
            READ
          </div>
          {grouped.read.map(({ bucket, items }) => (
            <div key={`read-${bucket}`} className="mb-3">
              <div className="px-3 py-1 text-xs text-muted-foreground/80">{bucket}</div>
              {items.map((n) =>
                renderNotificationRow(
                  n,
                  isArchived ? undefined : () => archiveOne(n.id),
                  isArchived ? () => unarchiveOne(n.id) : undefined
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <HeaderIconButton className="relative" aria-label="Notifications">
          <Bell
            className={cn("h-4 w-4", showAnimations && "animate-bell-ring")}
            aria-hidden
          />
          {unreadCount > 0 && (
            <span
              className={cn(
                "absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground",
                showAnimations && "animate-badge-pulse"
              )}
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </HeaderIconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-h-[400px] overflow-y-auto p-0">
        <div className="flex items-center justify-between px-3 py-2 border-b">
          <span className="font-medium text-sm">Notifications</span>
          <div className="flex items-center gap-1">
            {!viewArchived && unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => void markAllRead()}
                loading={bulkAction === "markRead"}
                loadingText="Working…"
                disabled={Boolean(bulkAction)}
              >
                Mark all read
              </Button>
            )}
            {!viewArchived && activeNotifications.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => void archiveAll()}
                loading={bulkAction === "archive"}
                loadingText="Working…"
                disabled={Boolean(bulkAction)}
              >
                Archive all
              </Button>
            )}
          </div>
        </div>
        <Tabs value={viewArchived ? "archived" : "active"} onValueChange={(v) => setViewArchived(v === "archived")}>
          <TabsList className="w-full rounded-none border-b bg-transparent h-9 px-2">
            <TabsTrigger value="active" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:shadow-none">
              Active
            </TabsTrigger>
            <TabsTrigger value="archived" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:shadow-none">
              Archived
            </TabsTrigger>
          </TabsList>
          <TabsContent value="active" className="mt-0 p-0">
            {loading ? (
              <LoadingOverlay message="Loading notifications…" size="sm" className="py-6" />
            ) : activeNotifications.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground space-y-2">
                <p>No notifications</p>
                {archivedNotifications.length > 0 && (
                  <Button variant="link" size="sm" onClick={() => setViewArchived(true)}>
                    View archived
                  </Button>
                )}
              </div>
            ) : (
              <div className="py-1">{renderGroupedList(groupedActive, false)}</div>
            )}
          </TabsContent>
          <TabsContent value="archived" className="mt-0 p-0">
            {loading ? (
              <LoadingOverlay message="Loading notifications…" size="sm" className="py-6" />
            ) : archivedNotifications.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">
                No archived notifications
              </div>
            ) : (
              <div className="py-1">
                <div className="px-3 py-2 border-b">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs w-full justify-start"
                    onClick={() => void unarchiveAll()}
                    loading={bulkAction === "unarchive"}
                    loadingText="Working…"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5 mr-2" />
                    Unarchive all
                  </Button>
                </div>
                {renderGroupedList(groupedArchived, true)}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
