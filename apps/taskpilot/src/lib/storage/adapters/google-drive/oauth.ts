/**
 * Google OAuth helpers for Drive BYO storage (platform + BYO client modes).
 */

import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";

export const GOOGLE_DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "openid",
  "email",
] as const;

const OAUTH_STATE_COOKIE = "tp_storage_oauth";
const OAUTH_STATE_TTL_SEC = 600; // 10 minutes

export type OAuthStatePayload = {
  orgId: string;
  userId: string;
  connectionId: string;
  credentialMode: "platform_oauth" | "byo_oauth_client";
  codeVerifier: string;
  nonce: string;
};

function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    process.env.VERCEL_URL?.replace(/\/$/, "") ||
    "http://localhost:3000"
  );
}

export function getGoogleOAuthRedirectUri(): string {
  return `${getAppUrl()}/api/integrations/storage/google/callback`;
}

export function getPlatformGoogleClient(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

function signState(body: string): string {
  const secret =
    process.env.STORAGE_STAGING_TOKEN_SECRET ||
    process.env.STORAGE_ENCRYPTION_KEY ||
    "taskpilot-oauth-state-dev";
  return createHash("sha256").update(`${secret}:${body}`).digest("base64url");
}

export async function setOAuthStateCookie(payload: OAuthStatePayload): Promise<void> {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signState(body);
  const jar = await cookies();
  jar.set(OAUTH_STATE_COOKIE, `${body}.${sig}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: OAUTH_STATE_TTL_SEC,
  });
}

export async function consumeOAuthStateCookie(): Promise<OAuthStatePayload | null> {
  const jar = await cookies();
  const raw = jar.get(OAUTH_STATE_COOKIE)?.value;
  jar.delete(OAUTH_STATE_COOKIE);
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  if (signState(body) !== sig) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as OAuthStatePayload;
  } catch {
    return null;
  }
}

export function buildGoogleAuthorizeUrl(opts: {
  clientId: string;
  codeChallenge: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: getGoogleOAuthRedirectUri(),
    response_type: "code",
    scope: GOOGLE_DRIVE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    code_challenge: opts.codeChallenge,
    code_challenge_method: "S256",
    state: opts.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export type GoogleTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
  id_token?: string;
};

export async function exchangeGoogleCode(opts: {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
}): Promise<GoogleTokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      redirect_uri: getGoogleOAuthRedirectUri(),
      grant_type: "authorization_code",
      code_verifier: opts.codeVerifier,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google token exchange failed: ${res.status} ${text}`);
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function refreshGoogleAccessToken(opts: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<GoogleTokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: opts.refreshToken,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`Google token refresh failed: ${res.status} ${text}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function revokeGoogleToken(token: string): Promise<void> {
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  } catch (e) {
    console.error("[storage] Google revoke failed", e);
  }
}

export function parseIdTokenEmail(idToken: string | undefined): {
  email: string | null;
  sub: string | null;
} {
  if (!idToken) return { email: null, sub: null };
  try {
    const [, payload] = idToken.split(".");
    if (!payload) return { email: null, sub: null };
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
      sub?: string;
    };
    return { email: json.email ?? null, sub: json.sub ?? null };
  } catch {
    return { email: null, sub: null };
  }
}
