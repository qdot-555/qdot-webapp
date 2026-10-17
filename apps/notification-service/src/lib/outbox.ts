import { eq, sql } from "drizzle-orm";
import { db } from "@/db/store";
import { notificationOutbox } from "@/db/schema";

/** How long a claimed job stays exclusive before another worker may reclaim it. */
export const OUTBOX_LEASE_MS = 2 * 60_000;

/** Backoff when delivery cannot run due to missing configuration (e.g. VAPID). */
export const CONFIG_DEFER_MS = 15 * 60_000;

export type ClaimedJob = {
  id: string;
  notificationId: string;
  recipientUserId: string;
  attempts: number;
  payload: Record<string, unknown>;
};

export async function claimOutboxJobs(limit: number): Promise<ClaimedJob[]> {
  const result = await db.execute<{
    id: string;
    notification_id: string;
    recipient_user_id: string;
    attempts: number;
    payload: Record<string, unknown>;
  }>(sql`
    UPDATE notification_outbox AS o
    SET status = 'processing',
        attempts = o.attempts + 1,
        locked_until = now() + interval '2 minutes',
        updated_at = now()
    WHERE o.id IN (
      SELECT id FROM notification_outbox
      WHERE (
          (status IN ('pending', 'failed') AND next_run_at <= now())
          OR (
            status = 'processing'
            AND (locked_until IS NULL OR locked_until < now())
          )
        )
      ORDER BY next_run_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    )
    RETURNING o.id, o.notification_id, o.recipient_user_id, o.attempts, o.payload
  `);

  return (
    Array.from(result) as unknown as Array<{
      id: string;
      notification_id: string;
      recipient_user_id: string;
      attempts: number;
      payload: Record<string, unknown>;
    }>
  ).map((r) => ({
    id: r.id,
    notificationId: r.notification_id,
    recipientUserId: r.recipient_user_id,
    attempts: Number(r.attempts ?? 0),
    payload: (r.payload ?? {}) as Record<string, unknown>,
  }));
}

export async function markOutboxSucceeded(id: string): Promise<void> {
  await db
    .update(notificationOutbox)
    .set({
      status: "succeeded",
      lastError: null,
      lockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(notificationOutbox.id, id));
}

export async function markOutboxFailed(
  id: string,
  error: string,
  attempts: number
): Promise<void> {
  const delayMs = Math.min(60_000, 2 ** Math.min(attempts, 6) * 1000);
  await db
    .update(notificationOutbox)
    .set({
      status: attempts >= 8 ? "dead" : "failed",
      lastError: error.slice(0, 2000),
      nextRunAt: new Date(Date.now() + delayMs),
      lockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(notificationOutbox.id, id));
}

/**
 * Requeue after a configuration error without burning attempts toward `dead`.
 * `attemptsAfterClaim` is the value returned from claim (already incremented).
 */
export async function markOutboxConfigFailed(
  id: string,
  error: string,
  attemptsAfterClaim: number,
  delayMs = CONFIG_DEFER_MS
): Promise<void> {
  await db
    .update(notificationOutbox)
    .set({
      status: "failed",
      attempts: Math.max(0, attemptsAfterClaim - 1),
      lastError: error.slice(0, 2000),
      nextRunAt: new Date(Date.now() + delayMs),
      lockedUntil: null,
      updatedAt: new Date(),
    })
    .where(eq(notificationOutbox.id, id));
}
