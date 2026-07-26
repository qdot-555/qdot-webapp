/**
 * @deprecated Prefer `@/lib/storage` — kept as thin re-exports for existing callers.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ATTACHMENTS_BUCKET,
  buildSupabaseStagingPath,
  isValidSupabaseStagingPath,
} from "@/lib/storage/adapters/supabase";
import {
  createDelegationAttachmentSignedUrl,
  isAllowedDelegationMimeType,
  maxDelegationUploadBytes,
  uploadDelegationStagingObject,
} from "./delegation-storage";

export function buildDescriptionStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  originalFileName: string
): { storagePath: string; sessionId: string; safeFileName: string } {
  return buildSupabaseStagingPath(workspaceSegment, taskId, userId, "description", originalFileName);
}

export function isValidDescriptionStagingPath(
  workspaceSegment: string,
  taskId: string,
  userId: string,
  storagePath: string
): boolean {
  return isValidSupabaseStagingPath(workspaceSegment, taskId, userId, "description", storagePath);
}

export { ATTACHMENTS_BUCKET as DESCRIPTION_ATTACHMENTS_BUCKET };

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
