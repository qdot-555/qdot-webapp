/**
 * Resolve client attachment payloads (staging token or legacy storagePath) into DB rows.
 */

import { getSupabaseStorageAdapter } from "./adapters/supabase";
import { isValidSupabaseStagingPath } from "./adapters/supabase";
import { resolveReadAdapter } from "./resolver";
import { verifyStagingToken } from "./staging-token";
import type { StoredObjectRef, StorageAttachmentKind, StorageScope } from "./types";

export type ClientAttachmentInput = {
  stagingToken?: string | null;
  storagePath?: string | null;
  fileName: string;
  sizeBytes: number;
  contentType?: string | null;
};

export type ResolvedAttachmentRow = {
  storagePath: string | null;
  storageProvider: string;
  storageConnectionId: string | null;
  externalFileId: string | null;
  externalUrl: string | null;
  checksum: string | null;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
};

export async function resolveAttachmentForCommit(opts: {
  att: ClientAttachmentInput;
  taskId: string;
  userId: string;
  kind: StorageAttachmentKind;
  workspaceSegment: string;
  scope: StorageScope;
}): Promise<{ ok: true; row: ResolvedAttachmentRow } | { ok: false; error: string }> {
  const { att, taskId, userId, kind, workspaceSegment, scope } = opts;

  if (att.stagingToken) {
    const payload = verifyStagingToken(att.stagingToken);
    if (!payload) {
      return { ok: false, error: "Invalid or expired staging token" };
    }
    if (payload.taskId !== taskId || payload.uploaderUserId !== userId) {
      return { ok: false, error: "Staging token mismatch" };
    }
    if (payload.kind !== kind) {
      return { ok: false, error: "Staging token kind mismatch" };
    }

    const staged = {
      provider: payload.provider,
      connectionId: payload.connectionId,
      handle: payload.handle,
      fileName: payload.fileName,
      contentType: payload.contentType,
      sizeBytes: payload.sizeBytes,
      checksum: payload.checksum,
    };

    const adapter = await resolveReadAdapter({
      provider: payload.provider,
      connectionId: payload.connectionId,
    });
    const committed = await adapter.commit(staged, scope);

    return {
      ok: true,
      row: {
        storagePath: committed.storagePath,
        storageProvider: committed.provider,
        storageConnectionId: committed.connectionId,
        externalFileId: committed.externalFileId,
        externalUrl: committed.externalUrl,
        checksum: committed.checksum,
        fileName: committed.fileName,
        contentType: committed.contentType,
        sizeBytes: committed.sizeBytes,
      },
    };
  }

  // Legacy path: storagePath only (Supabase)
  if (!att.storagePath) {
    return { ok: false, error: "Missing staging token or storage path" };
  }
  if (!isValidSupabaseStagingPath(workspaceSegment, taskId, userId, kind, att.storagePath)) {
    return { ok: false, error: `Invalid ${kind} attachment path` };
  }

  const adapter = getSupabaseStorageAdapter();
  const committed = await adapter.commit(
    {
      provider: "supabase",
      connectionId: null,
      handle: att.storagePath,
      fileName: att.fileName,
      contentType: att.contentType || "application/octet-stream",
      sizeBytes: att.sizeBytes,
      checksum: null,
    },
    scope
  );

  return {
    ok: true,
    row: {
      storagePath: committed.storagePath,
      storageProvider: "supabase",
      storageConnectionId: null,
      externalFileId: null,
      externalUrl: null,
      checksum: null,
      fileName: committed.fileName,
      contentType: committed.contentType,
      sizeBytes: committed.sizeBytes,
    },
  };
}

export function storedRefFromRow(row: ResolvedAttachmentRow): StoredObjectRef {
  return {
    provider: row.storageProvider as "supabase" | "google_drive",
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
