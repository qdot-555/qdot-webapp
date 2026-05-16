import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyMsg91AccessToken } from "@/lib/auth/msg91";
import {
  findProfileByEmail,
  findProfileByPhone,
} from "@/lib/auth/profile-lookup";
import { signSession } from "@/lib/auth/session";
import { setAuthSessionCookie } from "@/lib/auth/cookies";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";
import { isMsg91AuthEnabled } from "@/lib/auth/feature-flags";

// #region agent log
function dbgLog(message: string, data: Record<string, unknown>) {
  fetch("http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": "37c31d",
    },
    body: JSON.stringify({
      sessionId: "37c31d",
      runId: "otp-login-debug",
      location: "api/auth/msg91/verify/route.ts",
      message,
      data,
      timestamp: Date.now(),
    }),
  }).catch(() => {});
}
function _idTail(s: string | undefined | null): string {
  if (!s) return "";
  const digits = s.replace(/\D/g, "");
  return digits.length > 4 ? `***${digits.slice(-4)}` : `***${digits}`;
}
function _emailDomain(s: string | undefined | null): string {
  if (!s) return "";
  const at = s.lastIndexOf("@");
  return at >= 0 ? `***@${s.slice(at + 1)}` : "***";
}
function _decodeUserIdFromSession(token: string): string {
  try {
    const part = token.split(".")[0];
    const padded = part.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const json = atob(padded + "=".repeat(padLen));
    const obj = JSON.parse(json) as { userId?: string };
    return obj.userId ?? "";
  } catch {
    return "<decode-failed>";
  }
}
// #endregion

/**
 * POST /api/auth/msg91/verify
 *
 * Exchanges an MSG91-issued widget access token for a first-party app session.
 *
 * Flow:
 *   1. Client completes the MSG91 OTP widget flow and obtains an access token.
 *   2. Client POSTs `{ accessToken, identifier }` here.
 *   3. Server calls MSG91's `verifyAccessToken` to confirm the token is real.
 *   4. Server resolves the user profile by phone/email and issues a signed
 *      session cookie + workspace cookie.
 *
 * Request body:
 *   - accessToken: string  (JWT returned by `OTPWidget.verifyOTP`)
 *   - identifier:  string  (phone or email the user signed in with)
 *
 * Responses:
 *   - 200 { ok: true,  user, activeWorkspaceId }      - session established
 *   - 400 { ok: false, error }                        - bad request body
 *   - 401 { ok: false, error }                        - MSG91 rejected token
 *   - 404 { ok: false, error, code: "not_registered" } - no profile found
 *   - 503 { ok: false, error }                        - feature flag off
 */

const VerifySchema = z.object({
  accessToken: z.string().min(1, "accessToken is required"),
  identifier: z.string().min(1, "identifier is required"),
});

export async function POST(req: NextRequest) {
  if (!isMsg91AuthEnabled()) {
    return NextResponse.json(
      { ok: false, error: "MSG91 authentication is not enabled" },
      { status: 503 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const parsed = VerifySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid input",
      },
      { status: 400 }
    );
  }

  const { accessToken, identifier } = parsed.data;

  // #region agent log
  dbgLog("verify-entry: received body", {
    hypothesisId: "H3,H4",
    identifierTail: _idTail(identifier),
    identifierLen: identifier?.length ?? 0,
    accessTokenPrefix: accessToken ? accessToken.slice(0, 12) : "",
    accessTokenLen: accessToken?.length ?? 0,
  });
  // #endregion

  const verification = await verifyMsg91AccessToken(accessToken);
  if (!verification.ok) {
    console.warn(
      "[api/auth/msg91/verify] MSG91 verification failed:",
      verification.message
    );
    return NextResponse.json(
      {
        ok: false,
        error: verification.message ?? "OTP verification failed",
      },
      { status: 401 }
    );
  }

  const trimmedIdentifier = identifier.trim();
  const isEmail = trimmedIdentifier.includes("@");

  // #region agent log
  dbgLog("verify-after-msg91: MSG91 verification result", {
    hypothesisId: "H3",
    msg91ReturnedIdentifierTail: _idTail(verification.identifier),
    clientIdentifierTail: _idTail(trimmedIdentifier),
    isEmail,
  });
  // #endregion

  const profile = isEmail
    ? await findProfileByEmail(trimmedIdentifier)
    : await findProfileByPhone(trimmedIdentifier);

  // #region agent log
  dbgLog("verify-after-lookup: profile resolved", {
    hypothesisId: "H2,H5",
    lookupIdentifierTail: _idTail(trimmedIdentifier),
    profileFound: Boolean(profile),
    profileUserId: profile?.userId ?? null,
    profileEmailDomain: _emailDomain(profile?.email ?? null),
    profilePhoneTail: _idTail(profile?.phoneNumber ?? null),
    profileActiveWorkspaceId: profile?.activeWorkspaceId ?? null,
  });
  // #endregion

  if (!profile || !profile.userId) {
    return NextResponse.json(
      {
        ok: false,
        code: "not_registered",
        error: isEmail
          ? "This email is not registered."
          : "This phone number is not registered.",
      },
      { status: 404 }
    );
  }

  let token: string;
  try {
    token = await signSession({
      userId: profile.userId,
      email: profile.email,
      phoneNumber: profile.phoneNumber ?? undefined,
    });
  } catch (err) {
    console.error("[api/auth/msg91/verify] failed to sign session", err);
    return NextResponse.json(
      { ok: false, error: "Failed to create session" },
      { status: 500 }
    );
  }

  // #region agent log
  dbgLog("verify-after-sign: session signed", {
    hypothesisId: "H5",
    signedUserId: _decodeUserIdFromSession(token),
    expectedUserId: profile.userId,
    matches: _decodeUserIdFromSession(token) === profile.userId,
    tokenPrefix: token.slice(0, 12),
  });
  // #endregion

  try {
    await setAuthSessionCookie(token);
    if (profile.activeWorkspaceId) {
      await setWorkspaceCookie(profile.activeWorkspaceId);
    }
    // #region agent log
    dbgLog("verify-after-cookie: cookie set", {
      hypothesisId: "H1",
      signedUserId: _decodeUserIdFromSession(token),
      workspaceId: profile.activeWorkspaceId ?? null,
    });
    // #endregion
  } catch (err) {
    console.error("[api/auth/msg91/verify] failed to set cookies", err);
    return NextResponse.json(
      { ok: false, error: "Failed to persist session" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    user: {
      id: profile.userId,
      email: profile.email,
      displayName: profile.displayName,
      phoneNumber: profile.phoneNumber,
    },
    activeWorkspaceId: profile.activeWorkspaceId,
  });
}
