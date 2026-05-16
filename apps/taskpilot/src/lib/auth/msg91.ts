/**
 * MSG91 server-side OTP token verification.
 *
 * The MSG91 OTP widget runs on the client and, after a successful OTP entry,
 * returns a short-lived JWT-like access token. This module exchanges that
 * token with MSG91's server API to confirm it was indeed issued by MSG91 and
 * has not been tampered with. Any client-supplied access token MUST go through
 * `verifyMsg91AccessToken` before we trust the user's claimed identity.
 *
 * Reference (per provider docs):
 *   POST https://control.msg91.com/api/v5/widget/verifyAccessToken
 *   { "authkey": "<server-only authkey>", "access-token": "<jwt from widget>" }
 *
 * MSG91 returns a JSON envelope of the shape `{ type, message, data? }`. When
 * `type === "success"`, the access token is valid.
 */

const MSG91_VERIFY_URL =
  "https://control.msg91.com/api/v5/widget/verifyAccessToken";

export interface Msg91VerifyResult {
  readonly ok: boolean;
  /** Human-readable reason when `ok === false` (safe to log; not for end users). */
  readonly message?: string;
  /** Raw verified identifier, if MSG91 echoed it back. */
  readonly identifier?: string;
}

interface Msg91VerifyResponseBody {
  type?: string;
  message?: string;
  data?: {
    identifier?: string;
    [key: string]: unknown;
  };
}

/**
 * Calls MSG91 to verify a widget-issued access token.
 *
 * This function never throws on bad input or transport errors - it returns
 * a structured result so callers can map failures to user-friendly errors.
 */
export async function verifyMsg91AccessToken(
  accessToken: string
): Promise<Msg91VerifyResult> {
  const authkey = process.env.MSG91_AUTH_KEY;
  if (!authkey) {
    return { ok: false, message: "MSG91 auth key not configured" };
  }
  if (!accessToken || typeof accessToken !== "string") {
    return { ok: false, message: "Missing access token" };
  }

  let response: Response;
  try {
    response = await fetch(MSG91_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authkey, "access-token": accessToken }),
      cache: "no-store",
    });
  } catch (err) {
    console.error("[auth/msg91] verify request failed", err);
    return { ok: false, message: "Network error contacting MSG91" };
  }

  let body: Msg91VerifyResponseBody;
  try {
    body = (await response.json()) as Msg91VerifyResponseBody;
  } catch {
    return {
      ok: false,
      message: `Invalid response from MSG91 (HTTP ${response.status})`,
    };
  }

  const type = (body.type ?? "").toLowerCase();
  if (!response.ok || type !== "success") {
    return {
      ok: false,
      message:
        body.message ??
        `MSG91 verification failed (HTTP ${response.status})`,
    };
  }

  return {
    ok: true,
    message: body.message,
    identifier: body.data?.identifier,
  };
}
