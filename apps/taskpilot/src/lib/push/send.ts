import webpush from "web-push";
import { inArray } from "drizzle-orm";
import { db } from "@/data/store";
import { pushSubscriptions } from "@/db/schema";
import {
  notificationPushTag,
  pushSafeBody,
  resolveNotificationHref,
  type NotificationRecipientKind,
} from "@/lib/notifications/href";

export type PushNotificationRow = {
  id: string;
  recipientUserId: string;
  type: string;
  title: string;
  body?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  meta?: unknown;
  recipientKind?: NotificationRecipientKind;
};

const CONCURRENCY = 8;
let vapidConfigured = false;
let vapidMissingLogged = false;

function ensureVapid(): boolean {
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:support@taskpilot.app";

  if (!publicKey || !privateKey) {
    if (!vapidMissingLogged) {
      vapidMissingLogged = true;
      console.warn(
        "[Push] VAPID keys unset; skipping Web Push (set NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)"
      );
    }
    return false;
  }

  if (!vapidConfigured) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
  }
  return true;
}

async function mapPool<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx]!);
    }
  });
  await Promise.all(workers);
}

function metaRecord(meta: unknown): Record<string, unknown> | null {
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    return meta as Record<string, unknown>;
  }
  return null;
}

/** Best-effort fan-out; never throws to callers. */
export async function dispatchWebPush(rows: PushNotificationRow[]): Promise<void> {
  if (rows.length === 0) return;
  if (!ensureVapid()) return;

  try {
    const userIds = [...new Set(rows.map((r) => r.recipientUserId))];
    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, userIds));

    if (subs.length === 0) return;

    const byUser = new Map<string, typeof subs>();
    for (const sub of subs) {
      const list = byUser.get(sub.userId) ?? [];
      list.push(sub);
      byUser.set(sub.userId, list);
    }

    type Job = {
      row: PushNotificationRow;
      endpoint: string;
      p256dh: string;
      auth: string;
    };
    const jobs: Job[] = [];
    for (const row of rows) {
      const userSubs = byUser.get(row.recipientUserId);
      if (!userSubs?.length) continue;
      for (const sub of userSubs) {
        jobs.push({
          row,
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        });
      }
    }

    const deadEndpoints = new Set<string>();

    await mapPool(jobs, CONCURRENCY, async (job) => {
      if (deadEndpoints.has(job.endpoint)) return;

      const meta = metaRecord(job.row.meta);
      const href =
        (typeof meta?.href === "string" && meta.href) ||
        resolveNotificationHref({
          type: job.row.type,
          entityType: job.row.entityType,
          entityId: job.row.entityId,
          meta,
          recipientKind: job.row.recipientKind,
        });

      const payload = JSON.stringify({
        title: job.row.title,
        body: pushSafeBody(job.row.type, job.row.body),
        href,
        tag: notificationPushTag({
          type: job.row.type,
          entityType: job.row.entityType,
          entityId: job.row.entityId,
          meta,
          notificationId: job.row.id,
        }),
        notificationId: job.row.id,
      });

      try {
        await webpush.sendNotification(
          {
            endpoint: job.endpoint,
            keys: { p256dh: job.p256dh, auth: job.auth },
          },
          payload
        );
      } catch (err: unknown) {
        const statusCode =
          err && typeof err === "object" && "statusCode" in err
            ? Number((err as { statusCode: unknown }).statusCode)
            : undefined;
        if (statusCode === 404 || statusCode === 410) {
          deadEndpoints.add(job.endpoint);
          return;
        }
        console.error("[Push] send failed:", err);
      }
    });

    if (deadEndpoints.size > 0) {
      await db
        .delete(pushSubscriptions)
        .where(inArray(pushSubscriptions.endpoint, [...deadEndpoints]));
    }
  } catch (err) {
    console.error("[Push] dispatch failed:", err);
  }
}
