import { nanoid } from "nanoid";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DELEGATION_ATTACHMENTS_BUCKET = "task-delegation-attachments";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

/** Allowed upload MIME types (broad but excludes executables). */
const ALLOWED_PREFIXES = [
  "image/",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument",
  "application/vnd.ms-excel",
  "application/vnd.oasis.opendocument",
];

export function isAllowedDelegationMimeType(contentType: string): boolean {
  const ct = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ct) return false;
  return ALLOWED_PREFIXES.some((p) => (p.endsWith("/") ? ct.startsWith(p) : ct === p || ct.startsWith(p + ".")));
}

export function maxDelegationUploadBytes(): number {
  return MAX_UPLOAD_BYTES;
}

/**
 * Build staging object path: `{workspaceId}/{taskId}/staging/{userId}/{sessionId}/{safeFileName}`.
 */
export function buildDelegationStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  originalFileName: string
): { storagePath: string; sessionId: string; safeFileName: string } {
  const safeFileName = sanitizeFileName(originalFileName);
  const sessionId = nanoid(12);
  const storagePath = `${workspaceSegment}/${taskId}/staging/${userId}/${sessionId}/${safeFileName}`;
  return { storagePath, sessionId, safeFileName };
}

function sanitizeFileName(name: string): string {
  const base = name.replace(/^.*[/\\]/, "").replace(/\0/g, "") || "file";
  return base.slice(0, 200);
}

/**
 * Validates that `storagePath` is a staging object for this workspace segment, task, and uploader.
 */
export function isValidDelegationStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  storagePath: string
): boolean {
  const parts = storagePath.split("/").filter(Boolean);
  if (parts.length < 6) return false;
  const [ws, tid, staging, uid] = parts;
  if (ws !== workspaceSegment || tid !== taskId || staging !== "staging" || uid !== userId) return false;
  return true;
}

export async function uploadDelegationStagingObject(
  admin: SupabaseClient,
  storagePath: string,
  body: ArrayBuffer,
  contentType: string
): Promise<{ error: string | null }> {
  const { error } = await admin.storage.from(DELEGATION_ATTACHMENTS_BUCKET).upload(storagePath, body, {
    contentType: contentType || "application/octet-stream",
    upsert: false,
  });
  return { error: error?.message ?? null };
}

export async function createDelegationAttachmentSignedUrl(
  admin: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 3600
): Promise<{ url: string | null; error: string | null }> {
  const { data, error } = await admin.storage
    .from(DELEGATION_ATTACHMENTS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error) return { url: null, error: error.message };
  return { url: data?.signedUrl ?? null, error: null };
}
