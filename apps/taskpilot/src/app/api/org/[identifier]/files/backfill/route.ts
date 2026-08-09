import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { auditLog } from "@/db/schema";
import { requireFileExplorerAdmin } from "@/lib/files/auth";
import { filesApiError } from "@/lib/files/http";
import { advanceBackfillForOrg, startOrResumeBackfill } from "@/lib/files/backfill";

const Params = z.object({ identifier: z.string().uuid() });

type Ctx = { params: Promise<{ identifier: string }> };

export async function POST(_req: Request, context: Ctx) {
  try {
    const { identifier } = Params.parse(await context.params);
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
    return filesApiError("files/backfill", e);
  }
}
