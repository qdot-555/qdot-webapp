import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyMsg91AccessToken } from "@/lib/auth/msg91";
import {
  authIdentifiersAgree,
  findProfileByEmail,
  findProfileByPhone,
} from "@/lib/auth/profile-lookup";
import { signSession } from "@/lib/auth/session";
import { setAuthSessionCookie } from "@/lib/auth/cookies";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";
import { isMsg91AuthEnabled } from "@/lib/auth/feature-flags";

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
 *   - 400 { ok: false, error }                        - bad body, or client
 *                                                       identifier does not
 *                                                       match MSG91's verified
 *                                                       identifier
 *   - 401 { ok: false, error }                        - MSG91 rejected token
 *                                                       or returned no
 *                                                       identifier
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

  // Security-critical: the identifier we resolve a profile by MUST come from
  // MSG91's verified response, never from the client request body. Trusting
  // the client `identifier` here would let an attacker holding a valid
  // access token for their own number sign in as another user by simply
  // sending the victim's email/phone.
  const verifiedIdentifier = verification.identifier?.trim() ?? "";
  if (!verifiedIdentifier) {
    console.warn(
      "[api/auth/msg91/verify] MSG91 verification succeeded but returned no identifier"
    );
    return NextResponse.json(
      { ok: false, error: "OTP verification did not return an identifier" },
      { status: 401 }
    );
  }

  if (!authIdentifiersAgree(identifier, verifiedIdentifier)) {
    console.warn(
      "[api/auth/msg91/verify] client identifier does not match verified token"
    );
    return NextResponse.json(
      { ok: false, error: "Identifier does not match verified token" },
      { status: 400 }
    );
  }

  const isEmail = verifiedIdentifier.includes("@");

  const profile = isEmail
    ? await findProfileByEmail(verifiedIdentifier)
    : await findProfileByPhone(verifiedIdentifier);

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

  try {
    await setAuthSessionCookie(token);
    if (profile.activeWorkspaceId) {
      await setWorkspaceCookie(profile.activeWorkspaceId);
    }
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
