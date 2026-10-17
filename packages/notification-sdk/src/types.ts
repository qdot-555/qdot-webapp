export type NotificationRecipientKind = "member" | "customer";

/** Intent accepted by the notification service (internal SDK contract). */
export type NotifyIntent = {
  recipientUserId: string;
  type: string;
  title: string;
  body?: string | null;
  meta?: Record<string, unknown> | null;
  entityType?: string | null;
  entityId?: string | null;
  recipientKind?: NotificationRecipientKind;
  /** Optional idempotency key (unique per recipient when set). */
  dedupeKey?: string | null;
  orgId?: string | null;
  /**
   * When false, persist in-app inbox only (skip Web Push outbox).
   * Default true when omitted.
   */
  deliverPush?: boolean;
};

export type NotifyResult = {
  ok: true;
  ids: string[];
};

export type NotificationClientOptions = {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  /**
   * When true, network/HTTP errors are logged and swallowed (returns null).
   * Default false — inbox-critical emits should fail closed.
   */
  bestEffort?: boolean;
};
