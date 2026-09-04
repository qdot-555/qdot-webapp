/**
 * Provider-agnostic storage types for task attachments.
 * Writes resolve adapter from org config; reads resolve from the stored row.
 */

export type StorageProviderId = "supabase" | "google_drive";

export type StorageAttachmentKind = "description" | "delegation" | "conversation";

export interface StorageScope {
  orgId: string | null;
  workspaceId: string;
  boardId: string;
  taskId: string;
  kind: StorageAttachmentKind;
  uploaderUserId: string;
}

/** What we persist. Exactly one of storagePath / externalFileId is set. */
export interface StoredObjectRef {
  provider: StorageProviderId;
  connectionId: string | null;
  storagePath: string | null;
  externalFileId: string | null;
  externalUrl: string | null;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  checksum: string | null;
  /** Drive folder id where the committed file was placed (Customer→FY or board). */
  driveParentFolderId?: string | null;
}

export type DownloadResult =
  | { kind: "redirect"; url: string; expiresInSeconds: number }
  | {
      kind: "stream";
      body: ReadableStream<Uint8Array>;
      contentType: string;
      contentLength?: number;
      fileName?: string;
    };

export interface StagedObject {
  provider: StorageProviderId;
  connectionId: string | null;
  /** supabase: storagePath | drive: fileId */
  handle: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  checksum: string | null;
}

export interface StorageAdapter {
  readonly id: StorageProviderId;
  uploadStaging(
    scope: StorageScope,
    file: { name: string; contentType: string; bytes: ArrayBuffer }
  ): Promise<StagedObject>;
  commit(staged: StagedObject, scope: StorageScope): Promise<StoredObjectRef>;
  createDownload(ref: StoredObjectRef): Promise<DownloadResult>;
  remove(ref: StoredObjectRef): Promise<void>;
  resolveFolder(
    scope: StorageScope
  ): Promise<{ externalFolderId: string; displayPath: string } | null>;
  healthCheck(): Promise<{ ok: boolean; code?: string; message?: string }>;
}

export type StorageWriteErrorClass = "transient" | "auth" | "quota" | "validation" | "unknown";

export class StorageWriteError extends Error {
  readonly className: StorageWriteErrorClass;
  readonly code: string;
  readonly provider: StorageProviderId;

  constructor(opts: {
    message: string;
    className: StorageWriteErrorClass;
    code: string;
    provider: StorageProviderId;
    cause?: unknown;
  }) {
    super(opts.message);
    this.name = "StorageWriteError";
    this.className = opts.className;
    this.code = opts.code;
    this.provider = opts.provider;
    if (opts.cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = opts.cause;
    }
  }
}
