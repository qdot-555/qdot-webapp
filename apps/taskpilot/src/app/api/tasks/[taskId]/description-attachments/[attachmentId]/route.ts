import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskDescriptionAttachment, taskDescriptionHistory, tasks } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { canWriteInWorkspace, getServerUser } from "@/lib/auth";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { canUserViewTask } from "@/lib/tasks/visibility";
import { resolveReadAdapter } from "@/lib/storage/resolver";
import type { StoredObjectRef } from "@/lib/storage/types";

const Params = z.object({
  taskId: z.string().uuid(),
  attachmentId: z.string().uuid(),
});

type RouteContext = { params: Promise<{ taskId: string; attachmentId: string }> };

async function loadAttachmentRow(taskId: string, attachmentId: string) {
  const [row] = await db
    .select({
      id: taskDescriptionAttachment.id,
      storagePath: taskDescriptionAttachment.storagePath,
      storageProvider: taskDescriptionAttachment.storageProvider,
      storageConnectionId: taskDescriptionAttachment.storageConnectionId,
      externalFileId: taskDescriptionAttachment.externalFileId,
      externalUrl: taskDescriptionAttachment.externalUrl,
      fileName: taskDescriptionAttachment.fileName,
      contentType: taskDescriptionAttachment.contentType,
      sizeBytes: taskDescriptionAttachment.sizeBytes,
      checksum: taskDescriptionAttachment.checksum,
    })
    .from(taskDescriptionAttachment)
    .innerJoin(
      taskDescriptionHistory,
      eq(taskDescriptionAttachment.descriptionHistoryId, taskDescriptionHistory.id)
    )
    .innerJoin(tasks, eq(taskDescriptionHistory.taskId, tasks.id))
    .where(and(eq(taskDescriptionAttachment.id, attachmentId), eq(tasks.id, taskId)))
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

    const canView = await canUserViewTask(db, {
      taskId,
      userId: user.id,
      role: access.workspace?.role ?? "viewer",
    });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const row = await loadAttachmentRow(taskId, attachmentId);
    if (!row) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const ref = toStoredRef(row);
    const adapter = await resolveReadAdapter(ref);
    const download = await adapter.createDownload(ref);

    if (download.kind === "redirect") {
      return NextResponse.redirect(download.url);
    }

    const headers = new Headers({
      "Content-Type": download.contentType,
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(download.fileName || ref.fileName)}"`,
    });
    if (download.contentLength != null) {
      headers.set("Content-Length", String(download.contentLength));
    }
    return new NextResponse(download.body, { status: 200, headers });
  } catch (e) {
    console.error("[description-attachments GET]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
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

    const canView = await canUserViewTask(db, {
      taskId,
      userId: user.id,
      role: access.workspace?.role ?? "viewer",
    });
    if (!canView) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const row = await loadAttachmentRow(taskId, attachmentId);
    if (!row) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }

    const ref = toStoredRef(row);
    try {
      const adapter = await resolveReadAdapter(ref);
      await adapter.remove(ref);
    } catch (storageErr) {
      // Still remove the DB row so the file disappears from the task UI.
      console.error("[description-attachments DELETE] storage remove failed", storageErr);
    }

    await db
      .delete(taskDescriptionAttachment)
      .where(eq(taskDescriptionAttachment.id, attachmentId));

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[description-attachments DELETE]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
