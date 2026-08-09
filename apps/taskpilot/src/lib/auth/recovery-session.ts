/**
 * Establish a Supabase recovery session from the current page URL.
 *
 * Recovery links (implicit flow) deliver credentials as:
 *   `#access_token=...&refresh_token=...&type=recovery`
 * (or the same params in the query string — some mail clients strip hashes).
 *
 * Older PKCE links (`?code=...`) are no longer issued by this app; if one is
 * opened we ask the user to request a fresh email.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type RecoverySessionResult =
  | { ok: true }
  | { ok: false; error: string };

function readAuthParamsFromLocation(): Record<string, string> {
  const params: Record<string, string> = {};
  if (typeof window === "undefined") return params;

  const hash = window.location.hash;
  if (hash.startsWith("#")) {
    new URLSearchParams(hash.slice(1)).forEach((value, key) => {
      params[key] = value;
    });
  }

  new URLSearchParams(window.location.search).forEach((value, key) => {
    params[key] = value;
  });

  return params;
}

function clearAuthParamsFromUrl(keep: Record<string, string>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.hash = "";
  for (const key of [
    "code",
    "access_token",
    "refresh_token",
    "expires_in",
    "expires_at",
    "token_type",
    "type",
    "provider_token",
    "provider_refresh_token",
    "error",
    "error_code",
    "error_description",
  ]) {
    url.searchParams.delete(key);
  }
  for (const [key, value] of Object.entries(keep)) {
    url.searchParams.set(key, value);
  }
  window.history.replaceState({}, "", url.pathname + url.search);
}

/**
 * Tries to create a logged-in recovery session from the current URL.
 */
export async function establishRecoverySession(
  supabase: SupabaseClient
): Promise<RecoverySessionResult> {
  const params = readAuthParamsFromLocation();

  if (params.error || params.error_description) {
    return {
      ok: false,
      error:
        params.error_description ||
        params.error ||
        "This password reset link is invalid.",
    };
  }

  const keepParams: Record<string, string> = { recovery: "1" };
  if (params.redirect) {
    keepParams.redirect = params.redirect;
  }

  // Legacy PKCE links — no longer issued; verifier will not be present.
  if (params.code && !params.access_token) {
    return {
      ok: false,
      error:
        "This reset link is from an older request and can no longer be used. Please request a new password reset email.",
    };
  }

  // Implicit grant tokens (hash or query)
  const accessToken = params.access_token;
  const refreshToken = params.refresh_token;
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) {
      return {
        ok: false,
        error:
          error.message ||
          "This password reset link is invalid or has expired.",
      };
    }
    clearAuthParamsFromUrl(keepParams);
    return { ok: true };
  }

  // Session may already exist (e.g. /auth/confirm set cookies on this client).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    return { ok: true };
  }

  return {
    ok: false,
    error:
      "This password reset link is invalid or has expired. Please request a new one.",
  };
}
