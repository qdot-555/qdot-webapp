import webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db/store";
import { pushSubscriptions } from "@/db/schema";
import {
  notificationPushTag,
  pushSafeBody,
  resolvePushHref,
} from "@/lib/payload";
import {
  decideOutboxOutcome,
  isGonePushStatus,
} from "@/lib/delivery-outcome";
import {
  claimOutboxJobs,
  markOutboxConfigFailed,
  markOutboxFailed,
  markOutboxSucceeded,
} from "@/lib/outbox";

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
      console.warn("[notify] VAPID keys unset; skipping Web Push");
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
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (i < items.length) {
        const idx = i++;
        await fn(items[idx]!);
      }
    }
  );
  await Promise.all(workers);
}

function pushStatusCode(err: unknown): number | undefined {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: unknown }).statusCode);
  }
  return undefined;
}

/** Drain up to `limit` outbox jobs and deliver Web Push. */
export async function drainOutbox(limit = 50): Promise<{
  claimed: number;
  succeeded: number;
  failed: number;
}> {
  // Claim first so lease/attempt accounting stays in one place; config failures
  // undo the attempt via markOutboxConfigFailed.
  const jobs = await claimOutboxJobs(limit);
  if (jobs.length === 0) {
    return { claimed: 0, succeeded: 0, failed: 0 };
  }

  if (!ensureVapid()) {
    for (const job of jobs) {
      await markOutboxConfigFailed(job.id, "VAPID keys unset", job.attempts);
    }
    return { claimed: jobs.length, succeeded: 0, failed: jobs.length };
  }

  const userIds = [...new Set(jobs.map((j) => j.recipientUserId))];
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, userIds));

  const byUser = new Map<string, typeof subs>();
  for (const sub of subs) {
    const list = byUser.get(sub.userId) ?? [];
    list.push(sub);
    byUser.set(sub.userId, list);
  }

  let succeeded = 0;
  let failed = 0;
  const deadEndpoints = new Set<string>();

  await mapPool(jobs, CONCURRENCY, async (job) => {
    const userSubs = byUser.get(job.recipientUserId) ?? [];
    if (userSubs.length === 0) {
      // No devices — treat as success (inbox row already exists).
      await markOutboxSucceeded(job.id);
      succeeded++;
      return;
    }

    const payload = job.payload;
    const type = String(payload.type ?? "unknown");
    const title = String(payload.title ?? "TaskPilot");
    const body = pushSafeBody(
      type,
      typeof payload.body === "string" ? payload.body : null
    );
    const meta =
      payload.meta && typeof payload.meta === "object"
        ? (payload.meta as Record<string, unknown>)
        : null;
    const entityType =
      typeof payload.entityType === "string" ? payload.entityType : null;
    const href = resolvePushHref({ type, entityType, meta });
    const tag = notificationPushTag({
      type,
      entityType,
      entityId:
        typeof payload.entityId === "string" ? payload.entityId : null,
      meta,
      notificationId: job.notificationId,
    });

    const json = JSON.stringify({
      title,
      body,
      href,
      tag,
      notificationId: job.notificationId,
    });

    let successCount = 0;
    let failureCount = 0;
    let lastFailure: string | null = null;

    for (const sub of userSubs) {
      if (deadEndpoints.has(sub.endpoint)) continue;
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          json
        );
        successCount++;
      } catch (err: unknown) {
        const statusCode = pushStatusCode(err);
        if (isGonePushStatus(statusCode)) {
          deadEndpoints.add(sub.endpoint);
          continue;
        }
        failureCount++;
        lastFailure = err instanceof Error ? err.message : String(err);
      }
    }

    const outcome = decideOutboxOutcome({
      subscriptionCount: userSubs.length,
      successCount,
      failureCount,
    });

    if (outcome === "succeeded") {
      if (failureCount > 0) {
        console.warn(
          `[notify] partial push failure notification=${job.notificationId} ok=${successCount} fail=${failureCount}`
        );
      }
      await markOutboxSucceeded(job.id);
      succeeded++;
      return;
    }

    await markOutboxFailed(
      job.id,
      lastFailure ?? "All push endpoints failed",
      job.attempts
    );
    failed++;
  });

  if (deadEndpoints.size > 0) {
    await db
      .delete(pushSubscriptions)
      .where(inArray(pushSubscriptions.endpoint, [...deadEndpoints]));
  }

  return { claimed: jobs.length, succeeded, failed };
}

export async function deleteSubscriptionByEndpoint(
  endpoint: string
): Promise<void> {
  await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint));
}
