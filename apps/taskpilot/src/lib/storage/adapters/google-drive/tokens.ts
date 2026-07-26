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

const REFRESH_SKEW_MS = 5 * 60 * 1000;

export async function getFreshAccessToken(
  conn: DecryptedStorageConnection
): Promise<string> {
  const expiresAt = conn.accessTokenExpiresAt?.getTime() ?? 0;
  if (conn.accessToken && expiresAt - Date.now() > REFRESH_SKEW_MS) {
    return conn.accessToken;
  }

  if (!conn.refreshToken) {
    await markConnectionNeedsReauth(conn.id, "NO_REFRESH_TOKEN", "Missing refresh token");
    throw mapGoogleError(401, "invalid_grant", "Missing refresh token");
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
    throw new Error("OAuth client credentials missing for storage connection");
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
