import { cookies } from "next/headers";
import { getSessionTtlSeconds } from "./session";

/**
 * Auth session cookie helpers.
 *
 * Centralizes the cookie name and security options so that any future change
 * (e.g. adjusting `sameSite` or the cookie domain) lives in exactly one place.
 */

export const AUTH_SESSION_COOKIE_NAME = "taskpilot_auth";

export interface AuthCookieOptions {
  readonly httpOnly: boolean;
  readonly secure: boolean;
  readonly sameSite: "lax" | "strict" | "none";
  readonly path: string;
  readonly maxAge: number;
}

/**
 * Returns the cookie options used when persisting an auth session token.
 *
 * - `httpOnly`: prevents JS access (XSS hardening).
 * - `secure`: only enabled in production so local HTTP dev still works.
 * - `sameSite=lax`: blocks third-party POSTs while allowing top-level navigations.
 * - `maxAge`: matches the session TTL configured via env.
 */
export function getAuthCookieOptions(): AuthCookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: getSessionTtlSeconds(),
  };
}

/** Persist an auth session token in the response cookies. */
export async function setAuthSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(AUTH_SESSION_COOKIE_NAME, token, getAuthCookieOptions());
}

/** Remove the auth session cookie (e.g. on logout). */
export async function clearAuthSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_SESSION_COOKIE_NAME);
}

/** Read the raw auth session cookie value, if present. */
export async function readAuthSessionCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(AUTH_SESSION_COOKIE_NAME)?.value ?? null;
}
