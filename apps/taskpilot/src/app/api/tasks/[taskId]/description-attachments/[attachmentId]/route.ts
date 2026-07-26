import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskDescriptionAttachment, taskDescriptionHistory, tasks } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { createDescriptionAttachmentSignedUrl } from "@/lib/description-storage";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { getTaskAccessContext } from "@/lib/worklog/server";

const Params = z.object({
  taskId: z.string().uuid(),
  attachmentId: z.string().uuid(),
});

type RouteContext = { params: Promise<{ taskId: string; attachmentId: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, attachmentId } = Params.parse(await context.params);

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const [row] = await db
      .select({
        storagePath: taskDescriptionAttachment.storagePath,
      })
      .from(taskDescriptionAttachment)
      .innerJoin(
        taskDescriptionHistory,
        eq(taskDescriptionAttachment.descriptionHistoryId, taskDescriptionHistory.id)
      )
      .innerJoin(tasks, eq(taskDescriptionHistory.taskId, tasks.id))
      .where(and(eq(taskDescriptionAttachment.id, attachmentId), eq(tasks.id, taskId)))
      .limit(1);

    if (!row) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const admin = createSupabaseAdmin();
    if (!admin) {
      return NextResponse.json({ ok: false, error: "File storage is not configured" }, { status: 503 });
    }

    const { url, error } = await createDescriptionAttachmentSignedUrl(admin, row.storagePath);
    if (!url || error) {
      return NextResponse.json({ ok: false, error: error ?? "Could not create download link" }, { status: 500 });
    }

    return NextResponse.redirect(url);
  } catch (e) {
    console.error("[description-attachments GET]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
