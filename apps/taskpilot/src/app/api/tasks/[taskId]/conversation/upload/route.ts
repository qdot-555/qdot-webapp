import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { canWriteInWorkspace, getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { getTaskAccessContext } from "@/lib/worklog/server";
import { uploadTaskAttachmentStaging } from "@/lib/storage/upload";
import { StorageWriteError } from "@/lib/storage/types";
import { maxUploadBytes } from "@/lib/storage/policy";
import {
  InvalidRequestBodyError,
  MULTIPART_OVERHEAD_BYTES,
  readBoundedFormData,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";

const IdParams = z.object({ taskId: z.string().uuid() });

type RouteContext = { params: Promise<{ taskId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = IdParams.parse(await context.params);

    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }
    // Owner-org writers by workspace role; the partner on a collaboration task (0077) too, since
    // it may post in that conversation (files are how the two organizations exchange documents).
    if (!canWriteInWorkspace(access.workspace?.role ?? "viewer")) {
      const rel = await getTaskRelationshipContext(db, taskId, user.id);
      if (!(rel?.isCollaborationTask && rel.canComment)) {
        return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
      }
    }

    const formData = await readBoundedFormData(
      req,
      maxUploadBytes() + MULTIPART_OVERHEAD_BYTES
    );
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Missing file" }, { status: 400 });
    }

    const result = await uploadTaskAttachmentStaging({
      taskId,
      userId: user.id,
      kind: "conversation",
      file,
    });

    return NextResponse.json({
      ok: true,
      file: {
        stagingToken: result.stagingToken,
        storagePath: result.storagePath,
        fileName: result.fileName,
        sizeBytes: result.sizeBytes,
        contentType: result.contentType,
        provider: result.provider,
        fellBackToPlatform: result.fellBackToPlatform ?? false,
      },
    });
  } catch (e) {
    console.error("[conversation-upload]", e);
    if (e instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        { ok: false, error: "Request body is too large" },
        { status: 413 }
      );
    }
    if (e instanceof InvalidRequestBodyError) {
      return NextResponse.json(
        { ok: false, error: "Invalid multipart request" },
        { status: 400 }
      );
    }
    if (e instanceof StorageWriteError) {
      const status =
        e.code === "SUPABASE_NOT_CONFIGURED" || e.code === "BUCKET_MISSING"
          ? 503
          : e.className === "validation"
            ? 400
            : 500;
      return NextResponse.json(
        {
          ok: false,
          error: e.className === "validation" ? e.message : "Unable to upload attachment",
          code: e.code,
        },
        { status }
      );
    }
    return handleApiError(e, "Unable to upload attachment", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
