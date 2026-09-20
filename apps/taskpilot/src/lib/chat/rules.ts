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
