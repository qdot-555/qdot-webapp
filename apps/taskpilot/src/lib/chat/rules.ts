import type { ChatKind } from "./types";

export const MAX_MESSAGE_BODY = 4000;
export const MAX_THREADS = 100;
export const MAX_MESSAGES_PAGE = 50;

export function dmPairKey(userA: string, userB: string): string {
  return [userA, userB].sort().join(":");
}

export function canCreateThreads(role: string): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

export function isUnreadThread(
  lastMessageAt: Date | null | undefined,
  lastReadAt: Date | null | undefined
): boolean {
  return !!(
    lastMessageAt &&
    (!lastReadAt || lastMessageAt.getTime() > lastReadAt.getTime())
  );
}

export function chatNotificationHref(
  participantKind: "member" | "customer",
  threadId: string
): string {
  return participantKind === "customer"
    ? `/portal?chat=${threadId}`
    : `/dashboard?chat=${threadId}`;
}

export function filterKindParam(
  filter: "all" | ChatKind
): ChatKind | undefined {
  return filter === "all" ? undefined : filter;
}

export const PRESENCE_TTL_MS = 90_000;

export type PresenceStatus = "unknown" | "online" | "offline";

/** Hide Offline until the first successful membership-gated presence read. */
export function presenceStatus(
  ready: boolean,
  online: boolean
): PresenceStatus {
  if (!ready) return "unknown";
  return online ? "online" : "offline";
}

export function presenceLabel(status: PresenceStatus): string | null {
  if (status === "online") return "Active now";
  if (status === "offline") return "Offline";
  return null;
}

/** Inbox vs Archived — never mix the two lists in the UI. */
export function matchesInboxTab(
  archived: boolean,
  tab: "active" | "archived"
): boolean {
  return tab === "archived" ? archived : !archived;
}

/** All / Internal / Customer / Groups — filter the cached list, do not refetch. */
export function matchesInboxKind(
  kind: ChatKind,
  filter: "all" | ChatKind
): boolean {
  return filter === "all" || kind === filter;
}

export function visibleInboxThreads<
  T extends { archived: boolean; kind: ChatKind },
>(
  threads: T[],
  tab: "active" | "archived",
  filter: "all" | ChatKind
): T[] {
  return threads.filter(
    (t) => matchesInboxTab(t.archived, tab) && matchesInboxKind(t.kind, filter)
  );
}

export function idsFromPresence(
  state: Record<string, Array<{ userId?: string } | undefined>>
): Set<string> {
  const ids = new Set<string>();
  for (const [key, metas] of Object.entries(state)) {
    if (key) ids.add(key);
    for (const meta of metas ?? []) {
      if (meta?.userId) ids.add(meta.userId);
    }
  }
  return ids;
}

export function intersectIds(
  online: Iterable<string>,
  allowed: Iterable<string>
): string[] {
  const allow = new Set(allowed);
  const out: string[] = [];
  for (const id of online) {
    if (allow.has(id)) out.push(id);
  }
  return out;
}

export const DELETED_MESSAGE_LABEL = "Message deleted";
export const CHAT_NOTIFICATION_BODY = "Open Messages to read it.";
export const CHAT_NOTIFICATION_REDACTED = "This message was deleted.";

export function tombstoneBody(
  deletedAt: Date | string | null | undefined,
  body: string
): string {
  return deletedAt ? "" : body;
}

export function isDeletedMessage(
  deletedAt: Date | string | null | undefined
): boolean {
  return !!deletedAt;
}

/** Newest page comes from the DB DESC; reverse for chronological display. */
export function chronologicalPage<T>(newestFirst: T[]): T[] {
  return [...newestFirst].reverse();
}
