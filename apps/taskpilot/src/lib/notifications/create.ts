import { after } from "next/server";
import { db } from "@/data/store";
import { notifications } from "@/db/schema";
import { dispatchWebPush, type PushNotificationRow } from "@/lib/push/send";
import {
  resolveNotificationHref,
  type NotificationRecipientKind,
} from "@/lib/notifications/href";

export type NotificationCreateInput = {
  recipientUserId: string;
  type: string;
  title: string;
  body?: string | null;
  meta?: Record<string, unknown> | null;
  entityType?: string | null;
  entityId?: string | null;
  /** Used to store portal-aware meta.href when not already set. */
  recipientKind?: NotificationRecipientKind;
};

function withHref(row: NotificationCreateInput): NotificationCreateInput {
  const meta = { ...(row.meta ?? {}) };
  if (typeof meta.href !== "string" || !meta.href) {
    meta.href = resolveNotificationHref({
      type: row.type,
      entityType: row.entityType,
      entityId: row.entityId,
      meta,
      recipientKind: row.recipientKind,
    });
  }
  return { ...row, meta };
}

function schedulePush(rows: PushNotificationRow[]): void {
  const run = () => {
    void dispatchWebPush(rows);
  };
  try {
    after(run);
  } catch {
    // Outside a Next.js request context (tests/scripts).
    run();
  }
}

/**
 * Insert in-app notification rows, then schedule Web Push via `after()`
 * so the domain request is not blocked. Call only after domain commit.
 */
export async function createNotifications(
  rows: NotificationCreateInput[]
): Promise<void> {
  if (rows.length === 0) return;

  const prepared = rows.map(withHref);

  try {
    const inserted = await db
      .insert(notifications)
      .values(
        prepared.map((r) => ({
          recipientUserId: r.recipientUserId,
          type: r.type,
          title: r.title,
          body: r.body ?? null,
          meta: r.meta ?? null,
          entityType: r.entityType ?? null,
          entityId: r.entityId ?? null,
        }))
      )
      .returning({
        id: notifications.id,
        recipientUserId: notifications.recipientUserId,
        type: notifications.type,
        title: notifications.title,
        body: notifications.body,
        entityType: notifications.entityType,
        entityId: notifications.entityId,
        meta: notifications.meta,
      });

    const kindByRecipient = new Map(
      prepared.map((r) => [r.recipientUserId, r.recipientKind] as const)
    );

    schedulePush(
      inserted.map((row) => ({
        ...row,
        recipientKind: kindByRecipient.get(row.recipientUserId),
      }))
    );
  } catch (err) {
    console.error("[Notifications] Failed to create:", err);
  }
}

/** Single-row convenience wrapper. */
export async function createNotification(
  row: NotificationCreateInput
): Promise<void> {
  await createNotifications([row]);
}
