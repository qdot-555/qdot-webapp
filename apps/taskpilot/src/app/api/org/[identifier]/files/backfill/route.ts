import { NextResponse } from "next/server";
import { db } from "@/data/store";
import { auditLog } from "@/db/schema";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { advanceBackfillForOrg, startOrResumeBackfill } from "@/lib/files/backfill";

type Ctx = { params: Promise<{ identifier: string }> };

export async function POST(_req: Request, context: Ctx) {
  try {
    const { identifier } = await context.params;
    const auth = await requireFileExplorerAdmin(identifier);
    if ("error" in auth) return auth.error;

    const started = await startOrResumeBackfill(identifier);
    const progress = await advanceBackfillForOrg(identifier);

    try {
      await db.insert(auditLog).values({
        orgId: identifier,
        actorUserId: auth.user.id,
        entityType: "files",
        entityId: identifier,
        action: "files.backfill",
        meta: { phase: progress.phase, indexed: progress.indexed, remapped: progress.remapped },
      });
    } catch (auditErr) {
      console.error("[files/backfill] audit failed", auditErr);
    }

    return NextResponse.json({ ok: true, started, ...progress });
  } catch (e) {
    console.error("[files/backfill]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
