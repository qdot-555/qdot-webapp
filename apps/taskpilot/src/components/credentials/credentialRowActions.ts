/**
 * Pure helpers powering credential row actions (open site, copy username/password/login pack).
 * Keeping these isolated from the grid component improves testability and reuse (SRP/DRY).
 */

import type { CredentialType } from "@/lib/hooks";

/**
 * Resolves the launch URL for a credential type. The URL lives at the type
 * level (shared across all records of that type) since it identifies the
 * target portal, not anything record-specific.
 */
export function resolveLaunchUrl(type: CredentialType | null | undefined): string | null {
  if (!type) return null;
  return normalizeUrl(type.siteUrl);
}

/**
 * Normalizes a user-entered URL: trims whitespace, prepends `https://` for
 * bare domains, and validates the result. Returns null if it cannot be parsed.
 */
export function normalizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Formats a username + password pair for clipboard, omitting absent fields.
 */
export function formatLoginPack(
  username: string | null | undefined,
  password: string | null | undefined,
): string {
  const lines: string[] = [];
  if (username) lines.push(`Username: ${username}`);
  if (password) lines.push(`Password: ${password}`);
  return lines.join("\n");
}

/**
 * Writes text to the system clipboard. Returns true on success, false otherwise.
 * Logs the underlying error so callers can show a generic toast.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.error("Clipboard write failed:", err);
  }
  return false;
}

/**
 * Opens a URL in a new tab with safe rel attributes. Returns true if the
 * browser accepted the open call.
 */
export function openUrlInNewTab(url: string): boolean {
  if (typeof window === "undefined") return false;
  const w = window.open(url, "_blank", "noopener,noreferrer");
  return !!w;
}
