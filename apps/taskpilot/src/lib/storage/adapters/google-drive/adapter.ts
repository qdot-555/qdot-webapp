/**
 * Google Drive StorageAdapter implementation.
 */

import { sanitizeFileName, isSafeDriveExternalUrl, isValidDriveId } from "../../policy";
import type { DecryptedStorageConnection } from "../../connections";
import type {
  DownloadResult,
  StagedObject,
  StorageAdapter,
  StorageScope,
  StoredObjectRef,
} from "../../types";
import { StorageWriteError } from "../../types";
import {
  driveDownloadStream,
  driveGetMeta,
  driveMoveFile,
  driveTrashFile,
  driveUploadMultipart,
} from "./client";
import { resolveBoardFolder, resolveCustomerFyFolder, resolveStagingFolder } from "./folders";
import { getFreshAccessToken } from "./tokens";
import { db } from "@/data/store";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import { pickCanonicalCustomerId } from "@/lib/files/names";
import { toIndianFy } from "@/lib/fy/indian";

export class GoogleDriveAdapter implements StorageAdapter {
  readonly id = "google_drive" as const;

  constructor(private readonly conn: DecryptedStorageConnection) {}

  async uploadStaging(
    scope: StorageScope,
    file: { name: string; contentType: string; bytes: ArrayBuffer }
  ): Promise<StagedObject> {
    const token = await getFreshAccessToken(this.conn);
    const staging = await resolveStagingFolder(this.conn);
    const safeName = sanitizeFileName(file.name);

    const meta = await driveUploadMultipart(token, {
      name: safeName,
      contentType: file.contentType,
      bytes: file.bytes,
      parentId: staging.externalFolderId,
      appProperties: {
        taskpilotOrgId: this.conn.orgId,
        taskpilotWorkspaceId: scope.workspaceId,
        taskpilotBoardId: scope.boardId,
        taskpilotTaskId: scope.taskId,
        taskpilotKind: scope.kind,
        taskpilotStaging: "1",
      },
    });

    return {
      provider: "google_drive",
      connectionId: this.conn.id,
      handle: meta.id,
      fileName: safeName,
      contentType: file.contentType || meta.mimeType || "application/octet-stream",
      sizeBytes: file.bytes.byteLength,
      checksum: meta.md5Checksum ?? null,
    };
  }

  async commit(staged: StagedObject, scope: StorageScope): Promise<StoredObjectRef> {
    if (!isValidDriveId(staged.handle)) {
      throw new StorageWriteError({
        message: "Invalid Drive file id",
        className: "validation",
        code: "INVALID_FILE_ID",
        provider: "google_drive",
      });
    }
    const token = await getFreshAccessToken(this.conn);

    const customerMap = await loadTaskCustomersByTaskIds(db, [scope.taskId]);
    const customerIds = (customerMap.get(scope.taskId) ?? []).map((c) => c.id);
    const canonicalCustomerId = pickCanonicalCustomerId(customerIds);
    const fyKey = toIndianFy(new Date()).key;

    let targetFolderId: string;
    let appProps: Record<string, string> = {
      taskpilotOrgId: this.conn.orgId,
      taskpilotWorkspaceId: scope.workspaceId,
      taskpilotBoardId: scope.boardId,
      taskpilotTaskId: scope.taskId,
      taskpilotKind: scope.kind,
      taskpilotStaging: "0",
    };

    if (canonicalCustomerId) {
      const fyFolder = await resolveCustomerFyFolder(this.conn, {
        customerId: canonicalCustomerId,
        fyKey,
      });
      targetFolderId = fyFolder.externalFolderId;
      appProps = {
        ...appProps,
        taskpilotCustomerId: canonicalCustomerId,
        taskpilotFyKey: fyKey,
      };
    } else {
      const boardFolder = await resolveBoardFolder(this.conn, scope);
      targetFolderId = boardFolder.externalFolderId;
    }

    let oldParent: string | null = null;
    try {
      const current = await driveGetMeta(token, staged.handle);
      oldParent = current.parents?.[0] ?? null;
    } catch {
      oldParent = null;
    }

    const meta = await driveMoveFile(token, staged.handle, targetFolderId, oldParent, appProps);

    const externalUrl =
      meta.webViewLink && isSafeDriveExternalUrl(meta.webViewLink) ? meta.webViewLink : null;

    return {
      provider: "google_drive",
      connectionId: this.conn.id,
      storagePath: null,
      externalFileId: meta.id,
      externalUrl,
      fileName: staged.fileName,
      contentType: staged.contentType,
      sizeBytes: staged.sizeBytes,
      checksum: meta.md5Checksum ?? staged.checksum,
      driveParentFolderId: targetFolderId,
    };
  }

  async createDownload(ref: StoredObjectRef): Promise<DownloadResult> {
    if (!ref.externalFileId) {
      throw new Error("Drive download requires externalFileId");
    }
    const token = await getFreshAccessToken(this.conn);
    const stream = await driveDownloadStream(token, ref.externalFileId);
    return {
      kind: "stream",
      body: stream.body,
      contentType: stream.contentType || ref.contentType,
      contentLength: stream.contentLength,
      fileName: ref.fileName,
    };
  }

  async remove(ref: StoredObjectRef): Promise<void> {
    if (!ref.externalFileId) return;
    const token = await getFreshAccessToken(this.conn);
    await driveTrashFile(token, ref.externalFileId);
  }

  async resolveFolder(scope: StorageScope) {
    return resolveBoardFolder(this.conn, scope);
  }

  async healthCheck(): Promise<{ ok: boolean; code?: string; message?: string }> {
    try {
      const token = await getFreshAccessToken(this.conn);
      if (this.conn.rootFolderId) {
        const meta = await driveGetMeta(token, this.conn.rootFolderId);
        if (meta.trashed) {
          return { ok: false, code: "ROOT_TRASHED", message: "Destination folder was deleted or moved to trash" };
        }
      }
      return { ok: true };
    } catch (e) {
      const err = e as { code?: string; message?: string };
      return { ok: false, code: err.code ?? "HEALTH_CHECK_FAILED", message: err.message ?? String(e) };
    }
  }
}

export function createGoogleDriveAdapter(conn: DecryptedStorageConnection): GoogleDriveAdapter {
  return new GoogleDriveAdapter(conn);
}
