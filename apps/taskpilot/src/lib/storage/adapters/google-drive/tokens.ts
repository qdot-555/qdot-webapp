/**
 * Access token manager for a Google Drive storage connection.
 */

import type { DecryptedStorageConnection } from "../../connections";
import {
  markConnectionNeedsReauth,
  updateAccessToken,
} from "../../connections";
import {
  getPlatformGoogleClient,
  refreshGoogleAccessToken,
} from "./oauth";
import { mapGoogleError } from "./errors";
import { StorageWriteError } from "../../types";

const REFRESH_SKEW_MS = 5 * 60 * 1000;

export async function getFreshAccessToken(
  conn: DecryptedStorageConnection
): Promise<string> {
  const expiresAt = conn.accessTokenExpiresAt?.getTime() ?? 0;
  const msLeft = expiresAt - Date.now();
  if (conn.accessToken && msLeft > REFRESH_SKEW_MS) {
    return conn.accessToken;
  }

  // Ciphertext present but plaintext missing ⇒ decrypt failed (wrong/missing STORAGE_ENCRYPTION_KEY)
  if (!conn.refreshToken) {
    const message = process.env.STORAGE_ENCRYPTION_KEY
      ? "Could not decrypt the stored Google refresh token. Restart the server after setting STORAGE_ENCRYPTION_KEY, then reconnect Google Drive."
      : "STORAGE_ENCRYPTION_KEY is not set in this process. Restart the Next.js server after adding it to .env.local.";
    await markConnectionNeedsReauth(conn.id, "TOKEN_DECRYPT_FAILED", message);
    // Last resort: use access token if Google still accepts it (not fully expired)
    if (conn.accessToken && msLeft > 0) {
      return conn.accessToken;
    }
    throw new StorageWriteError({
      message,
      className: "auth",
      code: "TOKEN_DECRYPT_FAILED",
      provider: "google_drive",
    });
  }

  let clientId = conn.clientId;
  let clientSecret = conn.clientSecret;
  if (conn.credentialMode === "platform_oauth") {
    const platform = getPlatformGoogleClient();
    if (!platform) {
      throw new Error("GOOGLE_OAUTH_CLIENT_ID/SECRET not configured");
    }
    clientId = platform.clientId;
    clientSecret = platform.clientSecret;
  }
  if (!clientId || !clientSecret) {
    await markConnectionNeedsReauth(
      conn.id,
      "MISSING_OAUTH_CLIENT",
      "OAuth client credentials missing for storage connection (decrypt failed or not stored)"
    );
    throw new StorageWriteError({
      message:
        "OAuth client credentials are missing. Reconnect Google Drive from Settings → Integrations → File storage.",
      className: "auth",
      code: "MISSING_OAUTH_CLIENT",
      provider: "google_drive",
    });
  }

  try {
    const tokens = await refreshGoogleAccessToken({
      refreshToken: conn.refreshToken,
      clientId,
      clientSecret,
    });
    const expires = new Date(Date.now() + tokens.expires_in * 1000);
    await updateAccessToken(conn.id, tokens.access_token, expires);
    conn.accessToken = tokens.access_token;
    conn.accessTokenExpiresAt = expires;
    return tokens.access_token;
  } catch (e) {
    const status = (e as Error & { status?: number }).status ?? 401;
    await markConnectionNeedsReauth(
      conn.id,
      "TOKEN_REFRESH_FAILED",
      e instanceof Error ? e.message : "Token refresh failed"
    );
    throw mapGoogleError(status, String(e), "Failed to refresh Google access token");
  }
}
