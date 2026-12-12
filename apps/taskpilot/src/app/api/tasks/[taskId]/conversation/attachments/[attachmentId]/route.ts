import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskConversationAttachment, taskConversationMessages } from "@/db/schema";
import { and, eq, ne } from "drizzle-orm";
import { canWriteInWorkspace, getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { canUserViewTask } from "@/lib/tasks/visibility";
import { resolveReadAdapter } from "@/lib/storage/resolver";
import { canUserReadMessage } from "@/lib/conversation/audience";
import type { StoredObjectRef } from "@/lib/storage/types";
import { isReadOnlyCollaborationRecord } from "@/lib/tasks/collaboration-record-guard";

const Params = z.object({
  taskId: z.string().uuid(),
  attachmentId: z.string().uuid(),
});

type RouteContext = { params: Promise<{ taskId: string; attachmentId: string }> };

async function loadAttachmentRow(taskId: string, attachmentId: string) {
  const [row] = await db
    .select({
      id: taskConversationAttachment.id,
      messageId: taskConversationAttachment.messageId,
      storagePath: taskConversationAttachment.storagePath,
      storageProvider: taskConversationAttachment.storageProvider,
      storageConnectionId: taskConversationAttachment.storageConnectionId,
      externalFileId: taskConversationAttachment.externalFileId,
      externalUrl: taskConversationAttachment.externalUrl,
      fileName: taskConversationAttachment.fileName,
      contentType: taskConversationAttachment.contentType,
      sizeBytes: taskConversationAttachment.sizeBytes,
      checksum: taskConversationAttachment.checksum,
    })
    .from(taskConversationAttachment)
    .innerJoin(
      taskConversationMessages,
      eq(taskConversationAttachment.messageId, taskConversationMessages.id)
    )
    .where(
      and(eq(taskConversationAttachment.id, attachmentId), eq(taskConversationMessages.taskId, taskId))
    )
    .limit(1);
  return row ?? null;
}

function toStoredRef(row: NonNullable<Awaited<ReturnType<typeof loadAttachmentRow>>>): StoredObjectRef {
  return {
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
}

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

    const row = await loadAttachmentRow(taskId, attachmentId);
    // An attachment has its message's audience: a guessed id of a hidden message is "not found".
    if (
      !row ||
      !(await canUserReadMessage(db, { taskId, userId: user.id, messageId: row.messageId, taskOrgId: access.task.orgId ?? null }))
    ) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const ref = toStoredRef(row);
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
    console.error("[conversation-attachments GET]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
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
    if (!canWriteInWorkspace(access.workspace?.role ?? "viewer")) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }
    if (await isReadOnlyCollaborationRecord(db, taskId, user.id)) {
      return NextResponse.json({ ok: false, error: "This collaboration has been stopped: it is a read-only record" }, { status: 409 });
    }

    const canView = await canUserViewTask(db, {
      taskId,
      userId: user.id,
      role: access.workspace?.role ?? "viewer",
    });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const row = await loadAttachmentRow(taskId, attachmentId);
    // An attachment has its message's audience: a guessed id of a hidden message is "not found".
    if (
      !row ||
      !(await canUserReadMessage(db, { taskId, userId: user.id, messageId: row.messageId, taskOrgId: access.task.orgId ?? null }))
    ) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const ref = toStoredRef(row);
    // A file handed over to another collaboration (0077) shares its stored object: the object
    // goes only with the last attachment that uses it.
    const [shared] = row.storagePath
      ? await db
          .select({ id: taskConversationAttachment.id })
          .from(taskConversationAttachment)
          .where(
            and(
              eq(taskConversationAttachment.storagePath, row.storagePath),
              eq(taskConversationAttachment.storageProvider, row.storageProvider),
              ne(taskConversationAttachment.id, attachmentId)
            )
          )
          .limit(1)
      : [];
    if (!shared) {
      try {
        const adapter = await resolveReadAdapter(ref);
        await adapter.remove(ref);
      } catch (storageErr) {
        console.error("[conversation-attachments DELETE] storage remove failed", storageErr);
      }
    }

    try {
      const { deleteExplorerEntriesForAttachment } = await import("@/lib/files/index-writer");
      await deleteExplorerEntriesForAttachment({
        attachmentKind: "conversation",
        attachmentId,
      });
    } catch (explorerErr) {
      console.error("[file-explorer] delete conversation attachment index failed", explorerErr);
    }

    await db
      .delete(taskConversationAttachment)
      .where(eq(taskConversationAttachment.id, attachmentId));

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[conversation-attachments DELETE]", e);
    return handleApiError(e, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
