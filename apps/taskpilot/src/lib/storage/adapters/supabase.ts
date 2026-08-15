/**
 * Supabase Storage adapter for task attachments (default provider).
 * Staging path is treated as the final path (no object move on commit).
 */

import { nanoid } from "nanoid";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { sanitizeFileName } from "../policy";
import type {
  DownloadResult,
  StagedObject,
  StorageAdapter,
  StorageScope,
  StoredObjectRef,
} from "../types";
import { StorageWriteError } from "../types";

export const ATTACHMENTS_BUCKET = "task-delegation-attachments";

const DESCRIPTION_STAGING = "description-staging";
const DELEGATION_STAGING = "staging";
const CONVERSATION_STAGING = "conversation-staging";

function stagingSegment(kind: StorageScope["kind"]): string {
  if (kind === "description") return DESCRIPTION_STAGING;
  if (kind === "conversation") return CONVERSATION_STAGING;
  return DELEGATION_STAGING;
}

export function buildSupabaseStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  kind: StorageScope["kind"],
  originalFileName: string
): { storagePath: string; sessionId: string; safeFileName: string } {
  const safeFileName = sanitizeFileName(originalFileName);
  const sessionId = nanoid(12);
  const storagePath = `${workspaceSegment}/${taskId}/${stagingSegment(kind)}/${userId}/${sessionId}/${safeFileName}`;
  return { storagePath, sessionId, safeFileName };
}

export function isValidSupabaseStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  kind: StorageScope["kind"],
  storagePath: string
): boolean {
  const parts = storagePath.split("/").filter(Boolean);
  if (parts.length < 6) return false;
  const [ws, tid, staging, uid] = parts;
  if (ws !== workspaceSegment || tid !== taskId || staging !== stagingSegment(kind) || uid !== userId) {
    return false;
  }
  return true;
}

async function requireAdmin(): Promise<SupabaseClient> {
  const admin = createSupabaseAdmin();
  if (!admin) {
    throw new StorageWriteError({
      message: "File storage is not configured (missing Supabase service role)",
      className: "validation",
      code: "SUPABASE_NOT_CONFIGURED",
      provider: "supabase",
    });
  }
  return admin;
}

export class SupabaseStorageAdapter implements StorageAdapter {
  readonly id = "supabase" as const;

  async uploadStaging(
    scope: StorageScope,
    file: { name: string; contentType: string; bytes: ArrayBuffer }
  ): Promise<StagedObject> {
    const admin = await requireAdmin();
    const workspaceSegment = scope.workspaceId || "no-workspace";
    const { storagePath, safeFileName } = buildSupabaseStagingPath(
      workspaceSegment,
      scope.taskId,
      scope.uploaderUserId,
      scope.kind,
      file.name
    );

    const { error } = await admin.storage.from(ATTACHMENTS_BUCKET).upload(storagePath, file.bytes, {
      contentType: file.contentType || "application/octet-stream",
      upsert: false,
    });

    if (error) {
      const isMissingBucket = error.message.toLowerCase().includes("bucket not found");
      throw new StorageWriteError({
        message: isMissingBucket
          ? `Storage bucket "${ATTACHMENTS_BUCKET}" is missing. Create it in Supabase Dashboard → Storage (private bucket).`
          : error.message,
        className: isMissingBucket ? "validation" : "transient",
        code: isMissingBucket ? "BUCKET_MISSING" : "UPLOAD_FAILED",
        provider: "supabase",
        cause: error,
      });
    }

    return {
      provider: "supabase",
      connectionId: null,
      handle: storagePath,
      fileName: safeFileName,
      contentType: file.contentType || "application/octet-stream",
      sizeBytes: file.bytes.byteLength,
      checksum: null,
    };
  }

  async commit(staged: StagedObject, _scope: StorageScope): Promise<StoredObjectRef> {
    // Staging path is the final path — no object move.
    return {
      provider: "supabase",
      connectionId: null,
      storagePath: staged.handle,
      externalFileId: null,
      externalUrl: null,
      fileName: staged.fileName,
      contentType: staged.contentType,
      sizeBytes: staged.sizeBytes,
      checksum: staged.checksum,
    };
  }

  async createDownload(ref: StoredObjectRef): Promise<DownloadResult> {
    if (!ref.storagePath) {
      throw new Error("Supabase download requires storagePath");
    }
    const admin = await requireAdmin();
    const expiresInSeconds = 3600;
    const { data, error } = await admin.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrl(ref.storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) {
      throw new Error(error?.message ?? "Could not create download link");
    }
    return { kind: "redirect", url: data.signedUrl, expiresInSeconds };
  }

  async remove(ref: StoredObjectRef): Promise<void> {
    if (!ref.storagePath) return;
    const admin = await requireAdmin();
    await admin.storage.from(ATTACHMENTS_BUCKET).remove([ref.storagePath]);
  }

  async resolveFolder(_scope: StorageScope) {
    return null;
  }

  async healthCheck(): Promise<{ ok: boolean; code?: string; message?: string }> {
    try {
      const admin = createSupabaseAdmin();
      if (!admin) {
        return { ok: false, code: "SUPABASE_NOT_CONFIGURED", message: "Missing service role" };
      }
      const { error } = await admin.storage.from(ATTACHMENTS_BUCKET).list("", { limit: 1 });
      if (error) {
        return { ok: false, code: "BUCKET_ERROR", message: error.message };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, code: "HEALTH_CHECK_FAILED", message: String(e) };
    }
  }
}

let singleton: SupabaseStorageAdapter | null = null;

export function getSupabaseStorageAdapter(): SupabaseStorageAdapter {
  if (!singleton) singleton = new SupabaseStorageAdapter();
  return singleton;
}
