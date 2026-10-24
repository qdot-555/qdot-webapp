import { chatNotificationHref } from "@/lib/chat/rules";

export type NotificationRecipientKind = "member" | "customer";

export type NotificationHrefInput = {
  type: string;
  entityType?: string | null;
  entityId?: string | null;
  meta?: Record<string, unknown> | null;
  /** When known at insert time; defaults to member for staff URLs. */
  recipientKind?: NotificationRecipientKind;
  /**
   * For a task on a board: "board" when the recipient is a member of the board's workspace,
   * "collaborator" when it reaches the task through a delegation (its projection of the board).
   */
  audience?: "board" | "collaborator";
};

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Build a deep link for an in-app notification (portal-aware). */
export function resolveNotificationHref(input: NotificationHrefInput): string {
  const meta = input.meta ?? null;
  const stored = asString(meta?.href);
  if (stored) return stored;

  const recipientKind = input.recipientKind ?? "member";
  const type = input.type;
  const entityType = input.entityType ?? null;
  const entityId = input.entityId ?? null;

  if (type === "org_chat_message" || entityType === "org_chat_thread") {
    const threadId = asString(meta?.threadId) || entityId;
    if (threadId) {
      return chatNotificationHref(
        recipientKind === "customer" ? "customer" : "member",
        threadId
      );
    }
  }

  if (type === "invitation" || entityType === "invitation") {
    const token = asString(meta?.token);
    if (token) return `/invite/${token}`;
  }

  const boardId = asString(meta?.boardId);
  const taskId =
    asString(meta?.taskId) ||
    (entityType === "task" ? (entityId ?? undefined) : undefined);
  const messageId = asString(meta?.messageId);
  let tab = asString(meta?.tab);

  if (
    !tab &&
    (type === "task_comment" ||
      type === "mention_comment" ||
      type === "task_conversation_message" ||
      type === "mention_conversation_message")
  ) {
    tab = "conversation";
  } else if (!tab && type === "mention_description") {
    tab = "overview";
  } else if (!tab && type === "task_escalation") {
    tab = "escalate";
  }

  if (boardId) {
    const base =
      recipientKind === "customer"
        ? `/portal/board/${boardId}`
        : input.audience === "collaborator"
          ? `/collaborations/board/${boardId}`
          : `/board/${boardId}`;

    if (!taskId) return base;

    const parts = [`task=${encodeURIComponent(taskId)}`];
    if (
      tab === "comments" ||
      tab === "conversation" ||
      tab === "activity" ||
      tab === "time" ||
      tab === "escalate"
    ) {
      parts.push(`tab=${tab === "comments" ? "conversation" : tab}`);
    } else if (tab === "details" || tab === "overview") {
      parts.push("tab=overview");
    }
    if (messageId) parts.push(`message=${encodeURIComponent(messageId)}`);
    return `${base}?${parts.join("&")}`;
  }

  return "/dashboard";
}

/** Stable Web Push notification tag for collapsing rapid updates. */
export function notificationPushTag(input: {
  type: string;
  entityType?: string | null;
  entityId?: string | null;
  meta?: Record<string, unknown> | null;
  notificationId?: string;
}): string {
  const meta = input.meta ?? null;
  if (input.type === "org_chat_message" || input.entityType === "org_chat_thread") {
    const threadId = asString(meta?.threadId) || input.entityId;
    if (threadId) return `org_chat_thread:${threadId}`;
  }
  if (input.type === "invitation" || input.entityType === "invitation") {
    const id = input.entityId || asString(meta?.invitationId);
    if (id) return `invitation:${id}`;
  }
  const taskId =
    asString(meta?.taskId) ||
    (input.entityType === "task" ? input.entityId : null);
  if (taskId) return `task:${taskId}`;
  if (input.notificationId) return `notification:${input.notificationId}`;
  return `notification:${input.type}`;
}

/** Lock-screen-safe body for Web Push (never message previews / tokens). */
export function pushSafeBody(type: string, dbBody: string | null | undefined): string {
  if (type === "org_chat_message") {
    return dbBody?.trim() || "Open Messages to read it.";
  }
  if (type === "invitation") {
    return "Open TaskPilot to respond.";
  }
  return "Open TaskPilot to view.";
}
