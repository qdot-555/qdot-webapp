/**
 * HMAC-signed staging tokens for provider-agnostic upload → commit handshake.
 * Token encodes what the server observed at upload time so PATCH cannot be lied to.
 */

import { createHmac, timingSafeEqual } from "crypto";
import type { StorageProviderId } from "./types";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const TOKEN_VERSION = 1;

export interface StagingTokenPayload {
  v: number;
  provider: StorageProviderId;
  connectionId: string | null;
  handle: string;
  taskId: string;
  uploaderUserId: string;
  kind: "description" | "delegation" | "conversation";
  fileName: string;
  contentType: string;
  sizeBytes: number;
  checksum: string | null;
  exp: number;
}

function getStagingSecret(): string {
  const key =
    process.env.STORAGE_STAGING_TOKEN_SECRET ||
    process.env.STORAGE_ENCRYPTION_KEY ||
    process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!key || key.length < 16) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "FATAL: STORAGE_STAGING_TOKEN_SECRET (or encryption key) must be set and >= 16 chars in production."
      );
    }
    return "taskpilot-staging-token-dev-secret-32b!";
  }
  return key;
}

function sign(body: string): string {
  return createHmac("sha256", getStagingSecret()).update(body).digest("base64url");
}

export function signStagingToken(
  payload: Omit<StagingTokenPayload, "v" | "exp"> & { exp?: number }
): string {
  const full: StagingTokenPayload = {
    ...payload,
    v: TOKEN_VERSION,
    exp: payload.exp ?? Date.now() + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = sign(body);
  return `${body}.${sig}`;
}

export function verifyStagingToken(token: string): StagingTokenPayload | null {
  try {
    const [body, sig] = token.split(".");
    if (!body || !sig) return null;
    const expected = sign(body);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as StagingTokenPayload;
    if (payload.v !== TOKEN_VERSION) return null;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    if (!payload.handle || !payload.taskId || !payload.uploaderUserId) return null;
    if (payload.provider !== "supabase" && payload.provider !== "google_drive") return null;
    return payload;
  } catch {
    return null;
  }
}
