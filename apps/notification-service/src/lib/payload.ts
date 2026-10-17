export type RecipientKind = "member" | "customer";

export function pushSafeBody(type: string, dbBody: string | null | undefined): string {
  if (type === "org_chat_message") {
    return dbBody?.trim() || "Open Messages to read it.";
  }
  if (type === "invitation") {
    return "Open TaskPilot to respond.";
  }
  return "Open TaskPilot to view.";
}

export function notificationPushTag(input: {
  type: string;
  entityType?: string | null;
  entityId?: string | null;
  meta?: Record<string, unknown> | null;
  notificationId?: string;
}): string {
  const meta = input.meta ?? null;
  const threadId =
    (typeof meta?.threadId === "string" && meta.threadId) ||
    (input.entityType === "org_chat_thread" ? input.entityId : null);
  if (input.type === "org_chat_message" || input.entityType === "org_chat_thread") {
    if (threadId) return `org_chat_thread:${threadId}`;
  }
  if (input.type === "invitation" || input.entityType === "invitation") {
    const id =
      input.entityId ||
      (typeof meta?.invitationId === "string" ? meta.invitationId : null);
    if (id) return `invitation:${id}`;
  }
  const taskId =
    (typeof meta?.taskId === "string" && meta.taskId) ||
    (input.entityType === "task" ? input.entityId : null);
  if (taskId) return `task:${taskId}`;
  if (input.notificationId) return `notification:${input.notificationId}`;
  return `notification:${input.type}`;
}

/** Same-app path: single leading slash, not protocol-relative `//`. */
const SAME_APP_HREF = /^\/(?!\/)/;

export function isSameAppRelativeHref(href: string): boolean {
  return SAME_APP_HREF.test(href);
}

export function resolveHref(input: {
  meta?: Record<string, unknown> | null;
}): string {
  const href = input.meta?.href;
  return typeof href === "string" && href.length > 0 ? href : "/dashboard";
}

/**
 * Href for the Web Push payload only. Never include invite tokens (or other
 * secrets) — lock-screen / OS notification surfaces can expose the payload.
 * Only same-app relative paths are allowed (blocks http(s):, //evil, javascript:).
 * In-app inbox rows keep the full meta.href for authenticated navigation.
 */
export function resolvePushHref(input: {
  type: string;
  entityType?: string | null;
  meta?: Record<string, unknown> | null;
}): string {
  if (input.type === "invitation" || input.entityType === "invitation") {
    return "/dashboard";
  }
  const raw = input.meta?.href;
  if (typeof raw !== "string" || !raw || !isSameAppRelativeHref(raw)) {
    return "/dashboard";
  }
  if (raw.startsWith("/invite/")) {
    return "/dashboard";
  }
  return raw;
}
