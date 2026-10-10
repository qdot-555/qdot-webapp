import type { ChatKind } from "./types";

export const MAX_MESSAGE_BODY = 4000;
export const MAX_THREADS = 100;
export const MAX_MESSAGES_PAGE = 50;
/** Cap for optional receiptIds enrichment on GET messages. */
export const MAX_RECEIPT_IDS = 100;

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

export type MessageDeliveryStatus = "sent" | "delivered" | "read";

export interface ReceiptTimes {
  deliveredAt: Date | string | null | undefined;
  readAt: Date | string | null | undefined;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return value;
}

/**
 * Aggregate peer receipts for author ticks.
 * - delivered = every peer has delivered_at (set on send)
 * - read = every peer has read_at
 * Times: latest delivered / latest read among peers (when all have that state).
 *
 * Empty receipts intentionally mean "sent" (e.g. postMessage with no peers).
 * listMessages must not call this with [] — use {@link deliveryFromReceiptRows}
 * so legacy / no-receipt messages stay `delivery: null` and hide ticks.
 */
export function aggregateMessageDelivery(receipts: ReceiptTimes[]): {
  status: MessageDeliveryStatus;
  deliveredAt: string | null;
  readAt: string | null;
} {
  if (receipts.length === 0) {
    return { status: "sent", deliveredAt: null, readAt: null };
  }
  const allDelivered = receipts.every((r) => !!r.deliveredAt);
  const allRead = receipts.every((r) => !!r.readAt);
  if (allRead) {
    const readTimes = receipts
      .map((r) => toIso(r.readAt))
      .filter((t): t is string => !!t)
      .sort();
    const deliveredTimes = receipts
      .map((r) => toIso(r.deliveredAt))
      .filter((t): t is string => !!t)
      .sort();
    return {
      status: "read",
      deliveredAt: deliveredTimes[deliveredTimes.length - 1] ?? null,
      readAt: readTimes[readTimes.length - 1] ?? null,
    };
  }
  if (allDelivered) {
    const deliveredTimes = receipts
      .map((r) => toIso(r.deliveredAt))
      .filter((t): t is string => !!t)
      .sort();
    return {
      status: "delivered",
      deliveredAt: deliveredTimes[deliveredTimes.length - 1] ?? null,
      readAt: null,
    };
  }
  return { status: "sent", deliveredAt: null, readAt: null };
}

/**
 * listMessages enrichment: only surface delivery when receipt rows exist.
 * Zero rows → null (do not treat as displayable "sent" ticks).
 */
export function deliveryFromReceiptRows(
  receipts: ReceiptTimes[]
): {
  status: MessageDeliveryStatus;
  deliveredAt: string | null;
  readAt: string | null;
} | null {
  if (receipts.length === 0) return null;
  return aggregateMessageDelivery(receipts);
}

export type ReceiptWithUser = ReceiptTimes & { userId: string };

/** Keep only receipts for peers who are still eligible in the thread. */
export function receiptsForEligiblePeers<T extends ReceiptWithUser>(
  receipts: T[],
  eligibleUserIds: ReadonlySet<string>
): T[] {
  return receipts.filter((r) => eligibleUserIds.has(r.userId));
}

/**
 * Aggregate ticks ignoring revoked / ineligible peers so they cannot block
 * "read" forever. If every receipt peer is ineligible, treat as read (vacuous).
 */
export function deliveryFromEligibleReceiptRows(
  receipts: ReceiptWithUser[],
  eligibleUserIds: ReadonlySet<string>
): {
  status: MessageDeliveryStatus;
  deliveredAt: string | null;
  readAt: string | null;
} | null {
  if (receipts.length === 0) return null;
  const active = receiptsForEligiblePeers(receipts, eligibleUserIds);
  if (active.length > 0) return deliveryFromReceiptRows(active);

  const deliveredTimes = receipts
    .map((r) => toIso(r.deliveredAt))
    .filter((t): t is string => !!t)
    .sort();
  const readTimes = receipts
    .map((r) => toIso(r.readAt))
    .filter((t): t is string => !!t)
    .sort();
  return {
    status: "read",
    deliveredAt: deliveredTimes[deliveredTimes.length - 1] ?? null,
    readAt:
      readTimes[readTimes.length - 1] ??
      deliveredTimes[deliveredTimes.length - 1] ??
      null,
  };
}

export function deliveryTooltip(opts: {
  sentAt: string;
  deliveredAt: string | null;
  readAt: string | null;
  formatTime: (iso: string) => string;
}): string {
  const lines = [`Sent ${opts.formatTime(opts.sentAt)}`];
  if (opts.deliveredAt) lines.push(`Delivered ${opts.formatTime(opts.deliveredAt)}`);
  if (opts.readAt) lines.push(`Read ${opts.formatTime(opts.readAt)}`);
  return lines.join("\n");
}
