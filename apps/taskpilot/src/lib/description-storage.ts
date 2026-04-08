import { nanoid } from "nanoid";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createDelegationAttachmentSignedUrl,
  isAllowedDelegationMimeType,
  maxDelegationUploadBytes,
  uploadDelegationStagingObject,
} from "./delegation-storage";

const DESCRIPTION_STAGING = "description-staging";

function sanitizeFileName(name: string): string {
  const base = name.replace(/^.*[/\\]/, "").replace(/\0/g, "") || "file";
  return base.slice(0, 200);
}

/**
 * Staging path: `{workspaceSegment}/{taskId}/description-staging/{userId}/{sessionId}/{safeFileName}`.
 */
export function buildDescriptionStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  originalFileName: string
): { storagePath: string; sessionId: string; safeFileName: string } {
  const safeFileName = sanitizeFileName(originalFileName);
  const sessionId = nanoid(12);
  const storagePath = `${workspaceSegment}/${taskId}/${DESCRIPTION_STAGING}/${userId}/${sessionId}/${safeFileName}`;
  return { storagePath, sessionId, safeFileName };
}

export function isValidDescriptionStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  storagePath: string
): boolean {
  const parts = storagePath.split("/").filter(Boolean);
  if (parts.length < 6) return false;
  const [ws, tid, descStaging, uid] = parts;
  if (ws !== workspaceSegment || tid !== taskId || descStaging !== DESCRIPTION_STAGING || uid !== userId)
    return false;
  return true;
}

export { DELEGATION_ATTACHMENTS_BUCKET as DESCRIPTION_ATTACHMENTS_BUCKET } from "./delegation-storage";

export function isAllowedDescriptionMimeType(contentType: string): boolean {
  return isAllowedDelegationMimeType(contentType);
}

export function maxDescriptionUploadBytes(): number {
  return maxDelegationUploadBytes();
}

export async function uploadDescriptionStagingObject(
  admin: SupabaseClient,
  storagePath: string,
  body: ArrayBuffer,
  contentType: string
): Promise<{ error: string | null }> {
  return uploadDelegationStagingObject(admin, storagePath, body, contentType);
}

export async function createDescriptionAttachmentSignedUrl(
  admin: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 3600
): Promise<{ url: string | null; error: string | null }> {
  return createDelegationAttachmentSignedUrl(admin, storagePath, expiresInSeconds);
}
