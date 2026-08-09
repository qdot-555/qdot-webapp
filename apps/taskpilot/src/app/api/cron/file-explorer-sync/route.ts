import { NextRequest, NextResponse } from "next/server";
import { processFileExplorerOutbox } from "@/lib/files/worker";
import { advanceAllBackfills } from "@/lib/files/backfill";
import { db } from "@/data/store";
import { fileExplorerEntries } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { enqueueFileExplorerOp } from "@/lib/files/outbox";

function isAuthorized(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (secret && auth === `Bearer ${secret}`) return true;

  const userAgent = req.headers.get("user-agent") ?? "";
  if (userAgent.includes("vercel-cron")) return true;

  const isTest = req.nextUrl.searchParams.get("test") === "1";
  if (isTest && process.env.NODE_ENV !== "production") return true;

  return false;
}

/**
 * Every 5 minutes: outbox + backfill + sample availability probes.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const outbox = await processFileExplorerOutbox(25);
  const backfillOrgs = await advanceAllBackfills(5);

  // Sample up to 50 available Drive rows for probe (enqueue; processed next ticks)
  const probeRows = await db
    .select({
      id: fileExplorerEntries.id,
      orgId: fileExplorerEntries.orgId,
    })
    .from(fileExplorerEntries)
    .where(
      and(
        eq(fileExplorerEntries.storageProvider, "google_drive"),
        eq(fileExplorerEntries.availability, "available"),
        sql`random() < 0.02`
      )
    )
    .limit(50);

  for (const row of probeRows) {
    await enqueueFileExplorerOp({
      orgId: row.orgId,
      op: "availability_probe",
      payload: { entryId: row.id },
    });
  }

  // Orphan index rows: attachment missing
  const orphanResult = await db.execute<{ id: string }>(sql`
    DELETE FROM file_explorer_entries e
    WHERE (
      (e.attachment_kind = 'description' AND NOT EXISTS (
        SELECT 1 FROM task_description_attachment a WHERE a.id = e.attachment_id
      ))
      OR
      (e.attachment_kind = 'delegation' AND NOT EXISTS (
        SELECT 1 FROM task_delegation_attachment a WHERE a.id = e.attachment_id
      ))
    )
    RETURNING e.id
  `);
  const orphansRemoved = Array.from(orphanResult).length;

  return NextResponse.json({
    ok: true,
    outbox,
    backfillOrgs,
    probesEnqueued: probeRows.length,
    orphansRemoved,
  });
}
