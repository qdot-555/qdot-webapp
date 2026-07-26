/**
 * Shared upload policy for task attachments (description + delegation).
 * Provider-agnostic MIME allowlist, size limits, and filename sanitization.
 */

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

export function isAllowedAttachmentMimeType(contentType: string): boolean {
  const ct = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ct) return false;
  return ALLOWED_PREFIXES.some((p) =>
    p.endsWith("/") ? ct.startsWith(p) : ct === p || ct.startsWith(p + ".")
  );
}

export function maxUploadBytes(): number {
  return MAX_UPLOAD_BYTES;
}

/**
 * Sanitize an original filename for storage (strip path, null bytes, truncate).
 * Also strips leading dots and control characters for Drive-safe names.
 */
export function sanitizeFileName(name: string): string {
  let base = name.replace(/^.*[/\\]/, "").replace(/\0/g, "") || "file";
  base = base.replace(/[\u0000-\u001f\u007f]/g, "");
  base = base.replace(/^\.+/, "") || "file";
  return base.slice(0, 200);
}

/** Drive file/folder ID shape (alphanumeric, underscore, hyphen). */
const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;

export function isValidDriveId(id: string): boolean {
  return DRIVE_ID_RE.test(id);
}

export function isSafeDriveExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    return u.hostname === "drive.google.com" || u.hostname === "docs.google.com";
  } catch {
    return false;
  }
}
