import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findProfilesByPhone,
  phoneDigits,
} from "@/lib/auth/profile-lookup";
import {
  buildResetPasswordPath,
  safeInternalPath,
} from "@/lib/auth/safe-redirect";
import {
  extractClientIp,
  hashKey,
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import { getAppBaseUrl } from "@/lib/invitation-tokens";

/**
 * POST /api/auth/forgot-password
 *
 * Prepares a password-recovery request: rate-limits and resolves phone → email.
 * The browser then calls `resetPasswordForEmail` with an implicit-flow client
 * so the email link works in any browser (no PKCE code verifier required).
 *
 * Request body:
 *   - email?: string
 *   - phone?: string
 *   - redirect?: string
 *
 * Responses:
 *   - 200 { ok: true, sendTo: string | null, redirectTo: string }
 *       sendTo is the email the client should pass to resetPasswordForEmail,
 *       or null when the identifier is unknown (client shows success anyway).
 *   - 400 / 409 / 429 as before
 *
 * Supabase dashboard: allow-list `{APP_URL}/reset-password`.
 */

const BodySchema = z
  .object({
    email: z.string().email().optional(),
    phone: z.string().min(1).optional(),
    redirect: z.string().optional(),
  })
  .refine((v) => Boolean(v.email?.trim() || v.phone?.trim()), {
    message: "Email or phone number is required",
  });

const IP_RATE_LIMIT: RateLimitOptions = { limit: 10, windowMs: 60_000 };
const IDENTIFIER_RATE_LIMIT: RateLimitOptions = { limit: 3, windowMs: 60_000 };

function tooManyRequests(headers: Record<string, string>) {
  return NextResponse.json(
    { ok: false, error: "Too many requests, please try again shortly" },
    { status: 429, headers }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const ipResult = rateLimit(`forgot-password:ip:${ip}`, IP_RATE_LIMIT);
  if (!ipResult.ok) {
    return tooManyRequests(rateLimitHeaders(ipResult, IP_RATE_LIMIT.limit));
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON" },
      { status: 400 }
    );
  }

  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid input",
      },
      { status: 400 }
    );
  }

  const emailInput = parsed.data.email?.trim().toLowerCase() ?? "";
  const phoneInput = parsed.data.phone?.trim() ?? "";
  const postResetRedirect = safeInternalPath(parsed.data.redirect, "");

  const identifierKey = emailInput
    ? `email:${emailInput}`
    : `phone:${phoneDigits(phoneInput).slice(-10)}`;

  if (identifierKey !== "phone:") {
    const idHash = await hashKey(identifierKey);
    const idResult = rateLimit(
      `forgot-password:id:${idHash}`,
      IDENTIFIER_RATE_LIMIT
    );
    if (!idResult.ok) {
      return tooManyRequests(
        rateLimitHeaders(idResult, IDENTIFIER_RATE_LIMIT.limit)
      );
    }
  }

  const resetPath = buildResetPasswordPath(postResetRedirect || null);
  const redirectTo = `${getAppBaseUrl()}${resetPath}`;

  if (emailInput) {
    // Always hand the email back so the browser can start a PKCE recovery.
    // Supabase does not reveal whether the address exists.
    return NextResponse.json({
      ok: true,
      sendTo: emailInput,
      redirectTo,
    });
  }

  const matching = await findProfilesByPhone(phoneInput);

  if (matching.length > 1) {
    return NextResponse.json(
      {
        ok: false,
        code: "duplicate_phone",
        error:
          "This phone number is linked to multiple accounts. Please contact support.",
      },
      { status: 409 }
    );
  }

  if (matching.length === 0 || !matching[0]?.email) {
    // Anti-enumeration: client shows success and does not send.
    return NextResponse.json({
      ok: true,
      sendTo: null,
      redirectTo,
    });
  }

  return NextResponse.json({
    ok: true,
    sendTo: matching[0].email.toLowerCase().trim(),
    redirectTo,
  });
}
