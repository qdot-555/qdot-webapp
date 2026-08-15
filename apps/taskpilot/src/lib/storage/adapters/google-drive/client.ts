/**
 * Minimal Google Drive REST client (files.create / get / update / delete).
 * Uses hardcoded googleapis.com endpoints only — no user-supplied URLs.
 */

import { isValidDriveId } from "../../policy";
import { mapGoogleError } from "./errors";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const code = (e as { code?: string })?.code;
      const retryable = code === "RATE_LIMITED" || code === "DRIVE_UNAVAILABLE" || code === "transient";
      const className = (e as { className?: string })?.className;
      if ((retryable || className === "transient") && i < attempts - 1) {
        await sleep(200 * Math.pow(2, i) + Math.random() * 100);
        continue;
      }
      throw e;
    }
  }
  throw lastErr;
}

export type DriveFileMeta = {
  id: string;
  name: string;
  mimeType?: string;
  size?: string;
  md5Checksum?: string;
  webViewLink?: string;
  parents?: string[];
  driveId?: string;
  trashed?: boolean;
};

export async function driveCreateFolder(
  accessToken: string,
  name: string,
  parentId: string | null,
  appProperties?: Record<string, string>
): Promise<DriveFileMeta> {
  return withRetry(async () => {
    const body: Record<string, unknown> = {
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId ? { parents: [parentId] } : {}),
      ...(appProperties ? { appProperties } : {}),
    };
    const res = await fetch(
      `${DRIVE_API}/files?supportsAllDrives=true&fields=id,name,webViewLink,driveId,parents`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      throw mapGoogleError(res.status, await res.text(), "Failed to create Drive folder");
    }
    return (await res.json()) as DriveFileMeta;
  });
}

export async function driveUploadMultipart(
  accessToken: string,
  opts: {
    name: string;
    contentType: string;
    bytes: ArrayBuffer;
    parentId: string;
    appProperties?: Record<string, string>;
  }
): Promise<DriveFileMeta> {
  if (!isValidDriveId(opts.parentId)) {
    throw mapGoogleError(400, "invalid parent", "Invalid parent folder id");
  }

  return withRetry(async () => {
    const metadata = {
      name: opts.name,
      parents: [opts.parentId],
      ...(opts.appProperties ? { appProperties: opts.appProperties } : {}),
    };
    const boundary = `tp_${Date.now()}`;
    const metaPart = JSON.stringify(metadata);
    const preamble = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${opts.contentType || "application/octet-stream"}\r\n\r\n`;
    const closing = `\r\n--${boundary}--`;
    const head = new TextEncoder().encode(preamble);
    const tail = new TextEncoder().encode(closing);
    const fileBytes = new Uint8Array(opts.bytes);
    const body = new Uint8Array(head.length + fileBytes.length + tail.length);
    body.set(head, 0);
    body.set(fileBytes, head.length);
    body.set(tail, head.length + fileBytes.length);

    const res = await fetch(
      `${UPLOAD_API}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,md5Checksum,webViewLink,parents,driveId`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );
    if (!res.ok) {
      throw mapGoogleError(res.status, await res.text(), "Failed to upload to Google Drive");
    }
    return (await res.json()) as DriveFileMeta;
  });
}

export async function driveMoveFile(
  accessToken: string,
  fileId: string,
  newParentId: string,
  oldParentId: string | null,
  appProperties?: Record<string, string>
): Promise<DriveFileMeta> {
  if (!isValidDriveId(fileId) || !isValidDriveId(newParentId)) {
    throw mapGoogleError(400, "invalid id", "Invalid Drive file or folder id");
  }
  return withRetry(async () => {
    const params = new URLSearchParams({
      supportsAllDrives: "true",
      addParents: newParentId,
      fields: "id,name,mimeType,size,md5Checksum,webViewLink,parents,driveId",
    });
    if (oldParentId && isValidDriveId(oldParentId)) {
      params.set("removeParents", oldParentId);
    }
    const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?${params}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(appProperties ? { appProperties } : {}),
    });
    if (!res.ok) {
      throw mapGoogleError(res.status, await res.text(), "Failed to move Drive file");
    }
    return (await res.json()) as DriveFileMeta;
  });
}

export async function driveGetMeta(
  accessToken: string,
  fileId: string
): Promise<DriveFileMeta> {
  if (!isValidDriveId(fileId)) {
    throw mapGoogleError(400, "invalid id", "Invalid Drive file id");
  }
  const res = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=id,name,mimeType,size,md5Checksum,webViewLink,parents,driveId,trashed`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw mapGoogleError(res.status, await res.text(), "Failed to get Drive file");
  }
  return (await res.json()) as DriveFileMeta;
}

export async function driveDownloadStream(
  accessToken: string,
  fileId: string
): Promise<{ body: ReadableStream<Uint8Array>; contentType: string; contentLength?: number }> {
  if (!isValidDriveId(fileId)) {
    throw mapGoogleError(400, "invalid id", "Invalid Drive file id");
  }
  const res = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok || !res.body) {
    throw mapGoogleError(res.status, await res.text(), "Failed to download Drive file");
  }
  const contentType = res.headers.get("content-type") || "application/octet-stream";
  const len = res.headers.get("content-length");
  return {
    body: res.body as ReadableStream<Uint8Array>,
    contentType,
    contentLength: len ? Number(len) : undefined,
  };
}

export async function driveTrashFile(accessToken: string, fileId: string): Promise<void> {
  if (!isValidDriveId(fileId)) return;
  const res = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (!res.ok && res.status !== 404) {
    throw mapGoogleError(res.status, await res.text(), "Failed to trash Drive file");
  }
}

/** Create a Drive shortcut pointing at targetFileId inside parentId. */
export async function driveCreateShortcut(
  accessToken: string,
  opts: {
    name: string;
    parentId: string;
    targetFileId: string;
    appProperties?: Record<string, string>;
  }
): Promise<DriveFileMeta> {
  if (!isValidDriveId(opts.parentId) || !isValidDriveId(opts.targetFileId)) {
    throw mapGoogleError(400, "invalid id", "Invalid Drive shortcut parent or target id");
  }
  return withRetry(async () => {
    const body: Record<string, unknown> = {
      name: opts.name,
      mimeType: "application/vnd.google-apps.shortcut",
      parents: [opts.parentId],
      shortcutDetails: { targetId: opts.targetFileId },
      ...(opts.appProperties ? { appProperties: opts.appProperties } : {}),
    };
    const res = await fetch(
      `${DRIVE_API}/files?supportsAllDrives=true&fields=id,name,mimeType,webViewLink,parents,driveId`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      throw mapGoogleError(res.status, await res.text(), "Failed to create Drive shortcut");
    }
    return (await res.json()) as DriveFileMeta;
  });
}

export async function driveRenameFile(
  accessToken: string,
  fileId: string,
  name: string
): Promise<DriveFileMeta> {
  if (!isValidDriveId(fileId)) {
    throw mapGoogleError(400, "invalid id", "Invalid Drive file id");
  }
  return withRetry(async () => {
    const res = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=id,name,webViewLink,parents,driveId`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name }),
      }
    );
    if (!res.ok) {
      throw mapGoogleError(res.status, await res.text(), "Failed to rename Drive file");
    }
    return (await res.json()) as DriveFileMeta;
  });
}

export async function driveListChildren(
  accessToken: string,
  parentId: string,
  pageSize = 100
): Promise<DriveFileMeta[]> {
  if (!isValidDriveId(parentId)) return [];
  const q = `'${parentId}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q,
    pageSize: String(pageSize),
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    fields: "files(id,name,mimeType,createdTime,appProperties)",
  });
  const res = await fetch(`${DRIVE_API}/files?${params}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw mapGoogleError(res.status, await res.text(), "Failed to list Drive files");
  }
  const json = (await res.json()) as { files?: DriveFileMeta[] };
  return json.files ?? [];
}
