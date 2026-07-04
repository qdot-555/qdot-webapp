/**
 * Open-redirect protection for auth flows (OAuth callback, password recovery).
 *
 * Only same-origin relative paths are allowed: must start with `/` and must not
 * start with `//` (protocol-relative) or contain a scheme.
 */

/** Profile entry point for the signed-in "change password" flow. */
export const CHANGE_PASSWORD_PATH = "/profile/standalone?tab=security";

/**
 * Returns a safe internal path, or `fallback` when `raw` is missing/unsafe.
 */
export function safeInternalPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("://")) return fallback;
  if (trimmed.includes("\\")) return fallback;
  return trimmed;
}

/**
 * True when `path` is a password-recovery destination (optionally with query).
 * Used by auth/callback to skip onboarding after a recovery email link.
 */
export function isPasswordResetPath(path: string): boolean {
  const pathname = path.split("?")[0]?.split("#")[0] ?? "";
  return pathname === "/reset-password";
}

/**
 * Builds the `/reset-password` path for the email-recovery flow only.
 *
 * Always includes `recovery=1` so the page can refuse normal signed-in sessions
 * (those must use Change password in profile settings).
 */
export function buildResetPasswordPath(
  postResetRedirect?: string | null
): string {
  const params = new URLSearchParams();
  params.set("recovery", "1");

  const safe = postResetRedirect
    ? safeInternalPath(postResetRedirect, "")
    : "";
  if (safe && !isPasswordResetPath(safe)) {
    params.set("redirect", safe);
  }

  return `/reset-password?${params.toString()}`;
}
