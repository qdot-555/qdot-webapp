/**
 * Custom app session token.
 *
 * Issues and verifies short-lived, HMAC-SHA256 signed tokens that we use as
 * a first-party authentication session after the MSG91 OTP flow has confirmed
 * the user's identity.
 *
 * Why not Supabase JWT? The MSG91 flow does not produce a Supabase session,
 * so we mint our own signed token. The format is intentionally simple and
 * dependency-free (no `jsonwebtoken`/`jose` package required) and uses the
 * Web Crypto API so the same module works in both Node and Edge runtimes.
 *
 * Token format: `<base64url(payload)>.<base64url(signature)>`
 *  - payload: JSON {userId, email, phoneNumber?, iat, exp}
 *  - signature: HMAC-SHA256(payload, AUTH_SESSION_SECRET)
 */

export interface SessionPayload {
  /** Application user id (matches `profiles.user_id`). */
  readonly userId: string;
  /** Primary email associated with the profile. */
  readonly email: string;
  /** Optional verified phone number used for OTP login. */
  readonly phoneNumber?: string;
  /** Issued-at timestamp in seconds since epoch. */
  readonly iat: number;
  /** Expiry timestamp in seconds since epoch. */
  readonly exp: number;
}

export type IssuableSessionPayload = Omit<SessionPayload, "iat" | "exp">;

/** Default session lifetime: 7 days. */
export const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

/** Minimum signing secret length (in characters) we are willing to accept. */
export const MIN_SECRET_LENGTH = 32;

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();

function getSecret(): string {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SESSION_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters long`
    );
  }
  return secret;
}

/** Returns the configured session TTL (in seconds), falling back to the default. */
export function getSessionTtlSeconds(): number {
  const raw = process.env.AUTH_SESSION_TTL_SECONDS;
  const parsed = raw ? Number(raw) : DEFAULT_SESSION_TTL_SECONDS;
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_SESSION_TTL_SECONDS;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    ENCODER.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + "=".repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Sign a session payload and return the encoded token string.
 *
 * @param payload User identity to embed in the session.
 * @param ttlSeconds Optional override for token lifetime (in seconds).
 */
export async function signSession(
  payload: IssuableSessionPayload,
  ttlSeconds: number = getSessionTtlSeconds()
): Promise<string> {
  if (!payload.userId || !payload.email) {
    throw new Error("Session payload must include userId and email");
  }
  const now = Math.floor(Date.now() / 1000);
  const full: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadBytes = ENCODER.encode(JSON.stringify(full));
  const payloadEncoded = bytesToBase64Url(payloadBytes);
  const key = await importHmacKey(getSecret());
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    ENCODER.encode(payloadEncoded)
  );
  const sigEncoded = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payloadEncoded}.${sigEncoded}`;
}

/**
 * Verify a session token and return its payload, or `null` if the token is
 * missing, malformed, has an invalid signature, or has expired.
 *
 * This function never throws on invalid input so callers can treat a `null`
 * return as "not authenticated".
 */
export async function verifySession(
  token: string | null | undefined
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string") return null;
  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0 || dotIndex === token.length - 1) return null;

  const payloadEncoded = token.slice(0, dotIndex);
  const sigEncoded = token.slice(dotIndex + 1);

  let secret: string;
  try {
    secret = getSecret();
  } catch (err) {
    console.error("[auth/session] verifySession: missing/invalid secret", err);
    return null;
  }

  try {
    const key = await importHmacKey(secret);
    const sigBytes = base64UrlToBytes(sigEncoded);
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      ENCODER.encode(payloadEncoded)
    );
    if (!isValid) return null;

    const payloadJson = DECODER.decode(base64UrlToBytes(payloadEncoded));
    const payload = JSON.parse(payloadJson) as SessionPayload;
    if (
      typeof payload.userId !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.exp !== "number" ||
      typeof payload.iat !== "number"
    ) {
      return null;
    }
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch (err) {
    console.warn("[auth/session] verifySession failed", err);
    return null;
  }
}
