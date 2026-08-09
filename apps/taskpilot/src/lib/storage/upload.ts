/**
 * Shared upload orchestration: resolve write adapter, upload staging, sign token,
 * with optional fallback to Supabase on Drive failures.
 */

import { getDelegationWorkspaceSegmentForTask } from "@/lib/delegation-task-access";
import { db } from "@/data/store";
import { tasks } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSupabaseStorageAdapter } from "./adapters/supabase";
import { resolveWriteAdapter } from "./resolver";
import { signStagingToken } from "./staging-token";
import {
  isAllowedAttachmentMimeType,
  maxUploadBytes,
  resolveAttachmentContentType,
} from "./policy";
import { StorageWriteError, type StorageAttachmentKind, type StorageScope } from "./types";
import { logStorageEvent } from "./observability";

export type UploadStagingResult = {
  stagingToken: string;
  fileName: string;
  sizeBytes: number;
  contentType: string;
  provider: string;
  /** True when Drive failed and we fell back to Supabase */
  fellBackToPlatform?: boolean;
  /** Legacy field for older clients */
  storagePath?: string | null;
};

export async function uploadTaskAttachmentStaging(opts: {
  taskId: string;
  userId: string;
  kind: StorageAttachmentKind;
  file: File;
}): Promise<UploadStagingResult> {
  if (opts.file.size > maxUploadBytes()) {
    throw new StorageWriteError({
      message: "File too large",
      className: "validation",
      code: "FILE_TOO_LARGE",
      provider: "supabase",
    });
  }
  const contentType = resolveAttachmentContentType(opts.file.name, opts.file.type);
  if (!isAllowedAttachmentMimeType(contentType)) {
    throw new StorageWriteError({
      message: "File type not allowed",
      className: "validation",
      code: "MIME_NOT_ALLOWED",
      provider: "supabase",
    });
  }

  const ctx = await getDelegationWorkspaceSegmentForTask(opts.taskId);
  if (!ctx) {
    throw new StorageWriteError({
      message: "Task not found",
      className: "validation",
      code: "TASK_NOT_FOUND",
      provider: "supabase",
    });
  }

  const [taskRow] = await db
    .select({ orgId: tasks.orgId, workspaceId: tasks.workspaceId })
    .from(tasks)
    .where(eq(tasks.id, opts.taskId))
    .limit(1);

  const workspaceId = taskRow?.workspaceId ?? ctx.workspaceSegment;
  const scope: StorageScope = {
    orgId: taskRow?.orgId ?? null,
    workspaceId: workspaceId === "no-workspace" ? "" : workspaceId,
    boardId: ctx.boardId,
    taskId: opts.taskId,
    kind: opts.kind,
    uploaderUserId: opts.userId,
  };

  const bytes = await opts.file.arrayBuffer();
  const resolution = await resolveWriteAdapter(
    workspaceId === "no-workspace" ? "" : workspaceId
  );

  const started = Date.now();
  try {
    const staged = await resolution.adapter.uploadStaging(scope, {
      name: opts.file.name,
      contentType,
      bytes,
    });
    const stagingToken = signStagingToken({
      provider: staged.provider,
      connectionId: staged.connectionId,
      handle: staged.handle,
      taskId: opts.taskId,
      uploaderUserId: opts.userId,
      kind: opts.kind,
      fileName: staged.fileName,
      contentType: staged.contentType,
      sizeBytes: staged.sizeBytes,
      checksum: staged.checksum,
    });

    logStorageEvent({
      event: "upload_staging",
      provider: staged.provider,
      orgId: scope.orgId,
      connectionId: staged.connectionId,
      taskId: opts.taskId,
      kind: opts.kind,
      bytes: staged.sizeBytes,
      durationMs: Date.now() - started,
      outcome: "success",
    });

    return {
      stagingToken,
      fileName: staged.fileName,
      sizeBytes: staged.sizeBytes,
      contentType: staged.contentType,
      provider: staged.provider,
      storagePath: staged.provider === "supabase" ? staged.handle : null,
    };
  } catch (e) {
    const err = e instanceof StorageWriteError ? e : null;
    const canFallback =
      resolution.fallbackToPlatform &&
      resolution.adapter.id !== "supabase" &&
      err &&
      (err.className === "transient" || err.className === "auth" || err.className === "quota");

    logStorageEvent({
      event: "upload_staging",
      provider: resolution.adapter.id,
      orgId: scope.orgId,
      connectionId: resolution.connectionId,
      taskId: opts.taskId,
      kind: opts.kind,
      bytes: bytes.byteLength,
      durationMs: Date.now() - started,
      outcome: canFallback ? "fallback" : "failure",
      errorCode: err?.code,
    });

    if (!canFallback) throw e;

    const supabase = getSupabaseStorageAdapter();
    const staged = await supabase.uploadStaging(scope, {
      name: opts.file.name,
      contentType,
      bytes,
    });
    const stagingToken = signStagingToken({
      provider: staged.provider,
      connectionId: null,
      handle: staged.handle,
      taskId: opts.taskId,
      uploaderUserId: opts.userId,
      kind: opts.kind,
      fileName: staged.fileName,
      contentType: staged.contentType,
      sizeBytes: staged.sizeBytes,
      checksum: staged.checksum,
    });

    return {
      stagingToken,
      fileName: staged.fileName,
      sizeBytes: staged.sizeBytes,
      contentType: staged.contentType,
      provider: "supabase",
      fellBackToPlatform: true,
      storagePath: staged.handle,
    };
  }
}
