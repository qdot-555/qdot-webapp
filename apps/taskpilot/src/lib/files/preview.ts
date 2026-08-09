export type PreviewMode = "image" | "pdf" | "none";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

export function previewModeForContentType(contentType: string | null | undefined): PreviewMode {
  const ct = (contentType || "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (IMAGE_TYPES.has(ct)) return "image";
  if (ct === "application/pdf") return "pdf";
  return "none";
}

/** Only allowlisted types may be served with Content-Disposition: inline. */
export function isInlinePreviewContentType(contentType: string | null | undefined): boolean {
  return previewModeForContentType(contentType) !== "none";
}

export function safeContentTypeForInline(contentType: string | null | undefined): string {
  const mode = previewModeForContentType(contentType);
  if (mode === "pdf") return "application/pdf";
  const ct = (contentType || "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (IMAGE_TYPES.has(ct)) return ct;
  return "application/octet-stream";
}
