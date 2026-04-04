import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { boards, taskDelegationAttachment, taskDelegationHistory, tasks } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { createDelegationAttachmentSignedUrl } from "@/lib/delegation-storage";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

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

    const [row] = await db
      .select({
        storagePath: taskDelegationAttachment.storagePath,
        taskWorkspaceId: tasks.workspaceId,
        taskBoardId: tasks.boardId,
      })
      .from(taskDelegationAttachment)
      .innerJoin(
        taskDelegationHistory,
        eq(taskDelegationAttachment.delegationHistoryId, taskDelegationHistory.id)
      )
      .innerJoin(tasks, eq(taskDelegationHistory.taskId, tasks.id))
      .where(and(eq(taskDelegationAttachment.id, attachmentId), eq(tasks.id, taskId)))
      .limit(1);

    if (!row) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    let effectiveWorkspaceId = row.taskWorkspaceId as string | null;
    if (!effectiveWorkspaceId) {
      const [b] = await db
        .select({ workspaceId: boards.workspaceId })
        .from(boards)
        .where(eq(boards.id, row.taskBoardId as string))
        .limit(1);
      effectiveWorkspaceId = b?.workspaceId ?? null;
    }

    if (effectiveWorkspaceId) {
      const workspace = await validateWorkspaceAccess(user.id, effectiveWorkspaceId);
      if (!workspace) {
        return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
      }
    }

    const admin = createSupabaseAdmin();
    if (!admin) {
      return NextResponse.json({ ok: false, error: "File storage is not configured" }, { status: 503 });
    }

    const { url, error } = await createDelegationAttachmentSignedUrl(admin, row.storagePath);
    if (!url || error) {
      return NextResponse.json({ ok: false, error: error ?? "Could not create download link" }, { status: 500 });
    }

    return NextResponse.redirect(url);
  } catch (e) {
    console.error("[delegation-attachments GET]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
