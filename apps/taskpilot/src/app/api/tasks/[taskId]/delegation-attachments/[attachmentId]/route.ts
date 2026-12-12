import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskDelegationAttachment, taskDelegationHistory, tasks } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { canUserViewTask } from "@/lib/tasks/visibility";
import { resolveReadAdapter } from "@/lib/storage/resolver";
import { historyEntryInScope, loadAssignmentHistoryScope } from "@/lib/tasks/assignment-history-scope";
import type { StoredObjectRef } from "@/lib/storage/types";

const Params = z.object({
  taskId: z.string().uuid(),
  attachmentId: z.string().uuid(),
});

type RouteContext = { params: Promise<{ taskId: string; attachmentId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, attachmentId } = Params.parse(await context.params);
    const inline = req.nextUrl.searchParams.get("inline") === "1";

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const canView = await canUserViewTask(db, {
      taskId,
      userId: user.id,
      role: access.workspace?.role ?? "viewer",
    });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const [row] = await db
      .select({
        storagePath: taskDelegationAttachment.storagePath,
        storageProvider: taskDelegationAttachment.storageProvider,
        storageConnectionId: taskDelegationAttachment.storageConnectionId,
        externalFileId: taskDelegationAttachment.externalFileId,
        externalUrl: taskDelegationAttachment.externalUrl,
        fileName: taskDelegationAttachment.fileName,
        contentType: taskDelegationAttachment.contentType,
        sizeBytes: taskDelegationAttachment.sizeBytes,
        checksum: taskDelegationAttachment.checksum,
        delegatedByUserId: taskDelegationHistory.delegatedByUserId,
        taskOrgId: tasks.orgId,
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
    // A handoff file belongs to the assignment entry it was attached to: only the org whose
    // entry it is may read it (same scope as the assignment history list).
    const scope = await loadAssignmentHistoryScope(db, { taskId, taskOrgId: row.taskOrgId, userId: user.id });
    if (!scope || !historyEntryInScope(scope, row.delegatedByUserId)) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const ref: StoredObjectRef = {
      provider: (row.storageProvider as "supabase" | "google_drive") || "supabase",
      connectionId: row.storageConnectionId,
      storagePath: row.storagePath,
      externalFileId: row.externalFileId,
      externalUrl: row.externalUrl,
      fileName: row.fileName,
      contentType: row.contentType || "application/octet-stream",
      sizeBytes: row.sizeBytes,
      checksum: row.checksum,
    };

    const adapter = await resolveReadAdapter(ref);
    const download = await adapter.createDownload(ref);

    if (download.kind === "redirect") {
      return NextResponse.redirect(download.url);
    }

    const { isInlinePreviewContentType, safeContentTypeForInline } = await import(
      "@/lib/files/preview"
    );
    const wantInline = inline && isInlinePreviewContentType(ref.contentType);
    const contentType = wantInline
      ? safeContentTypeForInline(ref.contentType)
      : download.contentType;
    const disposition = wantInline
      ? `inline; filename="${encodeURIComponent(download.fileName || ref.fileName)}"`
      : `attachment; filename="${encodeURIComponent(download.fileName || ref.fileName)}"`;

    const headers = new Headers({
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": disposition,
    });
    if (download.contentLength != null) {
      headers.set("Content-Length", String(download.contentLength));
    }
    return new NextResponse(download.body, { status: 200, headers });
  } catch (e) {
    console.error("[delegation-attachments GET]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
