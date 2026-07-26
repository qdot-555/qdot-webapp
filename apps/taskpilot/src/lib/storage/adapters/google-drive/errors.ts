/**
 * Typed Google Drive / OAuth errors for fallback and needs_reauth handling.
 */

import { StorageWriteError, type StorageWriteErrorClass } from "../../types";

export function mapGoogleError(
  status: number,
  body: string,
  fallbackMessage = "Google Drive request failed"
): StorageWriteError {
  const lower = body.toLowerCase();
  let className: StorageWriteErrorClass = "unknown";
  let code = "DRIVE_ERROR";
  let message = fallbackMessage;

  if (status === 401 || lower.includes("invalid_grant") || lower.includes("invalid credentials")) {
    className = "auth";
    code = "NEEDS_REAUTH";
    message = "Google Drive access was revoked or expired";
  } else if (status === 403 && (lower.includes("quota") || lower.includes("storagequota"))) {
    className = "quota";
    code = "QUOTA_EXCEEDED";
    message = "Google Drive storage quota exceeded";
  } else if (status === 403 && lower.includes("ratelimit")) {
    className = "transient";
    code = "RATE_LIMITED";
    message = "Google Drive rate limit exceeded";
  } else if (status === 429 || status >= 500) {
    className = "transient";
    code = status === 429 ? "RATE_LIMITED" : "DRIVE_UNAVAILABLE";
    message = status === 429 ? "Google Drive rate limit exceeded" : "Google Drive temporarily unavailable";
  } else if (status === 404) {
    className = "validation";
    code = "NOT_FOUND";
    message = "Destination folder was deleted or moved to trash";
  }

  return new StorageWriteError({
    message,
    className,
    code,
    provider: "google_drive",
    cause: { status, body },
  });
}
