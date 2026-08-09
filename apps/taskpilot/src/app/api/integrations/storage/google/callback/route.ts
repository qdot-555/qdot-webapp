import { NextRequest, NextResponse } from "next/server";
import { getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import {
  completeOAuthConnection,
  getStorageConnectionById,
} from "@/lib/storage/connections";
import {
  consumeOAuthStateCookie,
  exchangeGoogleCode,
  getPlatformGoogleClient,
  GOOGLE_DRIVE_SCOPES,
  parseIdTokenEmail,
} from "@/lib/storage/adapters/google-drive/oauth";

function settingsRedirect(query: Record<string, string>): NextResponse {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  const sp = new URLSearchParams(query);
  return NextResponse.redirect(`${base}/settings/integrations/storage?${sp.toString()}`);
}

/**
 * GET /api/integrations/storage/google/callback — OAuth redirect handler.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return settingsRedirect({ error: "unauthorized" });
    }

    const code = req.nextUrl.searchParams.get("code");
    const state = req.nextUrl.searchParams.get("state");
    const oauthError = req.nextUrl.searchParams.get("error");
    if (oauthError) {
      return settingsRedirect({ error: oauthError });
    }
    if (!code || !state) {
      return settingsRedirect({ error: "missing_code" });
    }

    const saved = await consumeOAuthStateCookie();
    if (!saved || saved.nonce !== state || saved.userId !== user.id) {
      return settingsRedirect({ error: "invalid_state" });
    }

    const admin = await validateOrgAdminAccess(user.id, saved.orgId);
    if (!admin) {
      return settingsRedirect({ error: "forbidden" });
    }

    const conn = await getStorageConnectionById(saved.connectionId);
    if (!conn) {
      return settingsRedirect({ error: "connection_not_found" });
    }

    let clientId: string;
    let clientSecret: string;
    if (saved.credentialMode === "byo_oauth_client") {
      if (!conn.clientId || !conn.clientSecret) {
        return settingsRedirect({ error: "missing_byo_client" });
      }
      clientId = conn.clientId;
      clientSecret = conn.clientSecret;
    } else {
      const platform = getPlatformGoogleClient();
      if (!platform) {
        return settingsRedirect({ error: "platform_oauth_not_configured" });
      }
      clientId = platform.clientId;
      clientSecret = platform.clientSecret;
    }

    const tokens = await exchangeGoogleCode({
      code,
      codeVerifier: saved.codeVerifier,
      clientId,
      clientSecret,
    });

    if (!tokens.refresh_token && !conn.refreshToken) {
      return settingsRedirect({ error: "no_refresh_token" });
    }

    const { email, sub } = parseIdTokenEmail(tokens.id_token);
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
    const refreshToken = tokens.refresh_token || conn.refreshToken;
    if (!refreshToken) {
      return settingsRedirect({ error: "no_refresh_token" });
    }

    await completeOAuthConnection({
      connectionId: saved.connectionId,
      refreshToken,
      accessToken: tokens.access_token,
      expiresAt,
      accountEmail: email,
      accountSubject: sub,
      scopes: tokens.scope?.split(/\s+/) ?? [...GOOGLE_DRIVE_SCOPES],
    });

    return settingsRedirect({ connected: "1", step: "folder" });
  } catch (e) {
    console.error("[storage/google/callback]", e);
    return settingsRedirect({ error: "callback_failed" });
  }
}
