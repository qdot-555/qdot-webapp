import { nanoid } from "nanoid";
import type { SupabaseClient } from "@supabase/supabase-js";

export const PROFILE_MEDIA_BUCKET = "profile-media";

export type ProfileMediaKind = "avatar" | "banner";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_BANNER_BYTES = 5 * 1024 * 1024; // 5 MiB

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isAllowedProfileMediaMimeType(contentType: string): boolean {
  const ct = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return ALLOWED_MIME.has(ct);
}

export function maxProfileMediaBytes(kind: ProfileMediaKind): number {
  return kind === "avatar" ? MAX_AVATAR_BYTES : MAX_BANNER_BYTES;
}

export function buildProfileMediaPath(
  userId: string,
  kind: ProfileMediaKind,
  originalFileName: string
): { storagePath: string; safeFileName: string } {
  const ext = extensionForFile(originalFileName);
  const id = nanoid(12);
  const safeFileName = `${id}${ext}`;
  const storagePath = `${userId}/${kind}/${safeFileName}`;
  return { storagePath, safeFileName };
}

function extensionForFile(name: string): string {
  const base = name.replace(/^.*[/\\]/, "").replace(/\0/g, "") || "image.jpg";
  const match = base.match(/\.(jpe?g|png|webp)$/i);
  if (match) return `.${match[1]!.toLowerCase().replace("jpeg", "jpg")}`;
  return ".jpg";
}

/**
 * True when `storagePath` is a profile-media object owned by `userId`.
 */
export function isOwnedProfileMediaPath(userId: string, storagePath: string): boolean {
  const parts = storagePath.split("/").filter(Boolean);
  if (parts.length < 3) return false;
  const [uid, kind] = parts;
  return uid === userId && (kind === "avatar" || kind === "banner");
}

/**
 * Extract storage path from a public Supabase URL for this bucket, if any.
 */
export function storagePathFromPublicUrl(
  publicUrl: string | null | undefined,
  supabaseUrl: string
): string | null {
  if (!publicUrl) return null;
  try {
    const base = supabaseUrl.replace(/\/$/, "");
    const prefix = `${base}/storage/v1/object/public/${PROFILE_MEDIA_BUCKET}/`;
    if (!publicUrl.startsWith(prefix)) return null;
    return decodeURIComponent(publicUrl.slice(prefix.length));
  } catch {
    return null;
  }
}

export async function uploadProfileMediaObject(
  admin: SupabaseClient,
  storagePath: string,
  body: ArrayBuffer,
  contentType: string
): Promise<{ error: string | null }> {
  const { error } = await admin.storage.from(PROFILE_MEDIA_BUCKET).upload(storagePath, body, {
    contentType: contentType || "image/jpeg",
    upsert: true,
    cacheControl: "3600",
  });
  return { error: error?.message ?? null };
}

export async function removeProfileMediaObject(
  admin: SupabaseClient,
  storagePath: string
): Promise<{ error: string | null }> {
  const { error } = await admin.storage.from(PROFILE_MEDIA_BUCKET).remove([storagePath]);
  return { error: error?.message ?? null };
}

export function getProfileMediaPublicUrl(
  admin: SupabaseClient,
  storagePath: string
): string {
  const { data } = admin.storage.from(PROFILE_MEDIA_BUCKET).getPublicUrl(storagePath);
  return data.publicUrl;
}
