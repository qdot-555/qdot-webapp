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
  isAllowedAttachmentMimeType,
  maxUploadBytes,
} from "@/lib/storage/policy";
import { createSupabaseAdmin } from "@/lib/supabase/admin";

export const DELEGATION_ATTACHMENTS_BUCKET = ATTACHMENTS_BUCKET;

export function isAllowedDelegationMimeType(contentType: string): boolean {
  return isAllowedAttachmentMimeType(contentType);
}

export function maxDelegationUploadBytes(): number {
  return maxUploadBytes();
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
  return buildSupabaseStagingPath(workspaceSegment, taskId, userId, "delegation", originalFileName);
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
  return isValidSupabaseStagingPath(workspaceSegment, taskId, userId, "delegation", storagePath);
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

/** @internal helper used by tests / legacy paths */
export function getAdminOrNull(): SupabaseClient | null {
  return createSupabaseAdmin();
}
