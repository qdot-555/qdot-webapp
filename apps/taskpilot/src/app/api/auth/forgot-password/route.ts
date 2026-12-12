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
import {
  readBoundedJson,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";
import { getAppBaseUrl } from "@/lib/invitation-tokens";
import { createSupabaseRecoveryServer } from "@/lib/supabase/recovery-server";

const BodySchema = z
  .object({
    email: z.string().email().max(320).optional(),
    phone: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .refine((value) => phoneDigits(value).length >= 10, "Invalid phone number")
      .optional(),
    redirect: z.string().max(2048).optional(),
  })
  .refine((value) => Boolean(value.email?.trim() || value.phone?.trim()), {
    message: "Email or phone number is required",
  });

const IP_RATE_LIMIT: RateLimitOptions = { limit: 10, windowMs: 60_000 };
const IDENTIFIER_RATE_LIMIT: RateLimitOptions = { limit: 3, windowMs: 60_000 };
const MAX_BODY_BYTES = 8 * 1024;
const GENERIC_SUCCESS = { ok: true };

function tooManyRequests(headers: Record<string, string>) {
  return NextResponse.json(
    { ok: false, error: "Too many requests, please try again shortly" },
    { status: 429, headers }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const ipResult = await rateLimit(`forgot-password:ip:${ip}`, IP_RATE_LIMIT);
  if (!ipResult.ok) {
    return tooManyRequests(rateLimitHeaders(ipResult, IP_RATE_LIMIT.limit));
  }

  let json: unknown;
  try {
    json = await readBoundedJson(req, MAX_BODY_BYTES);
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof RequestBodyTooLargeError
            ? "Request body is too large"
            : "Invalid JSON",
      },
      { status: error instanceof RequestBodyTooLargeError ? 413 : 400 }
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
  const identifierKey = emailInput
    ? `email:${emailInput}`
    : `phone:${phoneDigits(phoneInput).slice(-10)}`;
  const idHash = await hashKey(identifierKey);
  const identifierResult = await rateLimit(
    `forgot-password:id:${idHash}`,
    IDENTIFIER_RATE_LIMIT
  );
  if (!identifierResult.ok) {
    return tooManyRequests(
      rateLimitHeaders(identifierResult, IDENTIFIER_RATE_LIMIT.limit)
    );
  }

  const resetPath = buildResetPasswordPath(
    safeInternalPath(parsed.data.redirect, "") || null
  );
  const redirectTo = `${getAppBaseUrl()}${resetPath}`;
  let supabase: ReturnType<typeof createSupabaseRecoveryServer>;
  try {
    supabase = createSupabaseRecoveryServer();
  } catch (error) {
    console.error("[forgot-password] recovery client setup failed:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to process the request right now" },
      { status: 503 }
    );
  }

  let recoveryEmail = emailInput;
  if (!recoveryEmail) {
    try {
      const matching = await findProfilesByPhone(phoneInput);
      if (matching.length === 1) {
        recoveryEmail = matching[0]?.email.toLowerCase().trim() ?? "";
      }
    } catch (error) {
      console.error("[forgot-password] phone lookup failed:", error);
      return NextResponse.json(
        { ok: false, error: "Unable to process the request right now" },
        { status: 500 }
      );
    }
  }

  if (!recoveryEmail) {
    return NextResponse.json(GENERIC_SUCCESS);
  }

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(recoveryEmail, {
      redirectTo,
    });
    if (error) {
      console.error("[forgot-password] recovery request failed:", {
        status: error.status,
        code: error.code,
      });
    }
  } catch (error) {
    console.error("[forgot-password] unexpected failure:", error);
  }

  // Delivery results stay generic so the response cannot reveal account state.
  return NextResponse.json(GENERIC_SUCCESS);
}
