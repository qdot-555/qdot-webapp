import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { canWriteInWorkspace, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { getDelegationWorkspaceSegmentForTask } from "@/lib/delegation-task-access";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import {
  buildDescriptionStagingPath,
  DESCRIPTION_ATTACHMENTS_BUCKET,
  isAllowedDescriptionMimeType,
  maxDescriptionUploadBytes,
  uploadDescriptionStagingObject,
} from "@/lib/description-storage";

const IdParams = z.object({ taskId: z.string().uuid() });

type RouteContext = { params: Promise<{ taskId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = IdParams.parse(await context.params);

    const ctx = await getDelegationWorkspaceSegmentForTask(taskId);
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    const effectiveWorkspaceId = ctx.workspaceSegment !== "no-workspace" ? ctx.workspaceSegment : null;
    if (effectiveWorkspaceId) {
      const workspace = await validateWorkspaceAccess(user.id, effectiveWorkspaceId);
      if (!workspace) {
        return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
      }
      if (!canWriteInWorkspace(workspace.role)) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      }
    }

    const admin = createSupabaseAdmin();
    if (!admin) {
      return NextResponse.json(
        { ok: false, error: "File storage is not configured (missing Supabase service role)" },
        { status: 503 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Missing file" }, { status: 400 });
    }

    if (file.size > maxDescriptionUploadBytes()) {
      return NextResponse.json({ ok: false, error: "File too large" }, { status: 400 });
    }

    const contentType = file.type || "application/octet-stream";
    if (!isAllowedDescriptionMimeType(contentType)) {
      return NextResponse.json({ ok: false, error: "File type not allowed" }, { status: 400 });
    }

    const { storagePath, safeFileName } = buildDescriptionStagingPath(
      ctx.workspaceSegment,
      taskId,
      user.id,
      file.name
    );

    const buf = await file.arrayBuffer();
    const { error: upErr } = await uploadDescriptionStagingObject(admin, storagePath, buf, contentType);
    if (upErr) {
      console.error("[description-upload]", upErr);
      const isMissingBucket =
        typeof upErr === "string" && upErr.toLowerCase().includes("bucket not found");
      return NextResponse.json(
        {
          ok: false,
          error: isMissingBucket
            ? `Storage bucket "${DESCRIPTION_ATTACHMENTS_BUCKET}" is missing. Create it in Supabase Dashboard → Storage (private bucket), or run the project migration that creates it.`
            : upErr,
        },
        { status: isMissingBucket ? 503 : 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      file: {
        storagePath,
        fileName: safeFileName,
        sizeBytes: file.size,
        contentType,
      },
    });
  } catch (e) {
    console.error("[description-upload]", e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}
