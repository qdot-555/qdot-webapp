import { db } from "@/data/store";
import { fileExplorerSyncOutbox } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";

export type FileExplorerOutboxOp =
  | "index_upsert"
  | "index_delete"
  | "drive_ensure_shortcuts"
  | "drive_recanonicalize"
  | "drive_move_to_board"
  | "drive_trash_shortcut"
  | "availability_probe";

export async function enqueueFileExplorerOp(input: {
  orgId: string;
  op: FileExplorerOutboxOp;
  payload: Record<string, unknown>;
}): Promise<void> {
  await db.insert(fileExplorerSyncOutbox).values({
    orgId: input.orgId,
    op: input.op,
    payload: input.payload,
    status: "pending",
    attempts: 0,
    nextRunAt: new Date(),
  });
}

export type ClaimedOutboxJob = {
  id: string;
  orgId: string;
  op: string;
  payload: Record<string, unknown>;
  attempts: number;
};

/** Claim due jobs with SKIP LOCKED. */
export async function claimOutboxJobs(limit: number): Promise<ClaimedOutboxJob[]> {
  const result = await db.execute<{
    id: string;
    org_id: string;
    op: string;
    payload: Record<string, unknown>;
    attempts: number;
  }>(sql`
    UPDATE file_explorer_sync_outbox AS o
    SET status = 'processing',
        attempts = o.attempts + 1,
        updated_at = now()
    WHERE o.id IN (
      SELECT id FROM file_explorer_sync_outbox
      WHERE status IN ('pending', 'failed')
        AND next_run_at <= now()
      ORDER BY next_run_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    )
    RETURNING o.id, o.org_id, o.op, o.payload, o.attempts
  `);

  return (Array.from(result) as unknown as Array<{
    id: string;
    org_id: string;
    op: string;
    payload: Record<string, unknown>;
    attempts: number;
  }>).map((r) => ({
    id: r.id,
    orgId: r.org_id,
    op: r.op,
    payload: (r.payload ?? {}) as Record<string, unknown>,
    attempts: Number(r.attempts ?? 0),
  }));
}

export async function markOutboxSucceeded(id: string): Promise<void> {
  await db
    .update(fileExplorerSyncOutbox)
    .set({ status: "succeeded", lastError: null, updatedAt: new Date() })
    .where(eq(fileExplorerSyncOutbox.id, id));
}

export async function markOutboxFailed(id: string, attempts: number, error: string): Promise<void> {
  const dead = attempts >= 10;
  const delayMs = Math.min(60 * 60 * 1000, 5_000 * Math.pow(2, Math.min(attempts, 8)));
  await db
    .update(fileExplorerSyncOutbox)
    .set({
      status: dead ? "dead" : "failed",
      lastError: error.slice(0, 2000),
      nextRunAt: new Date(Date.now() + delayMs),
      updatedAt: new Date(),
    })
    .where(eq(fileExplorerSyncOutbox.id, id));
}

export async function countPendingOutbox(orgId?: string): Promise<number> {
  const conditions = [
    sql`${fileExplorerSyncOutbox.status} IN ('pending', 'failed', 'processing')`,
  ];
  if (orgId) conditions.push(eq(fileExplorerSyncOutbox.orgId, orgId));
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(fileExplorerSyncOutbox)
    .where(and(...conditions));
  return Number(row?.c ?? 0);
}
