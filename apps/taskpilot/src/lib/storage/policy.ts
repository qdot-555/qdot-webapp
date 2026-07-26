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
  "application/vnd.ms-powerpoint",
  "application/vnd.oasis.opendocument",
  "application/rtf",
  "application/json",
];

/** Extension → MIME when the browser sends empty type or application/octet-stream (common on Windows). */
const EXTENSION_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  rtf: "application/rtf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};

export function isAllowedAttachmentMimeType(contentType: string): boolean {
  const ct = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ct) return false;
  return ALLOWED_PREFIXES.some((p) =>
    p.endsWith("/") ? ct.startsWith(p) : ct === p || ct.startsWith(p + ".")
  );
}

/**
 * Resolve a usable content type for uploads. Browsers (especially Windows) often
 * leave File.type empty for Office docs; fall back to extension mapping.
 */
export function resolveAttachmentContentType(
  fileName: string,
  browserType: string | null | undefined
): string {
  const raw = (browserType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (raw && raw !== "application/octet-stream" && isAllowedAttachmentMimeType(raw)) {
    return raw;
  }

  const ext = fileName.includes(".")
    ? fileName.split(".").pop()?.trim().toLowerCase() ?? ""
    : "";
  const fromExt = ext ? EXTENSION_MIME[ext] : undefined;
  if (fromExt) return fromExt;

  // Keep browser type if present but unknown (caller will reject), else octet-stream
  return raw || "application/octet-stream";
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
