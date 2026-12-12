import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findProfilesByPhone, phoneDigits } from "@/lib/auth/profile-lookup";
import {
  extractClientIp,
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import {
  readBoundedJson,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";
import { createSupabaseServer } from "@/lib/supabase/server";

const LoginSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("email"),
    identifier: z.string().trim().email().max(320),
    password: z.string().min(1).max(256),
  }),
  z.object({
    type: z.literal("phone"),
    identifier: z.string().trim().min(7).max(32),
    password: z.string().min(1).max(256),
  }),
]);

const IP_RATE_LIMIT: RateLimitOptions = { limit: 10, windowMs: 60_000 };
const IDENTIFIER_RATE_LIMIT: RateLimitOptions = { limit: 5, windowMs: 60_000 };
const MAX_BODY_BYTES = 8 * 1024;
const INVALID_CREDENTIALS = "Invalid email/phone or password";

function tooManyRequests(headers: Record<string, string>) {
  return NextResponse.json(
    { ok: false, error: "Too many requests, please try again shortly" },
    { status: 429, headers }
  );
}

function invalidCredentials() {
  return NextResponse.json(
    { ok: false, error: INVALID_CREDENTIALS },
    { status: 401 }
  );
}

export async function POST(req: NextRequest) {
  const ipResult = await rateLimit(
    `password-login:ip:${extractClientIp(req)}`,
    IP_RATE_LIMIT
  );
  if (!ipResult.ok) {
    return tooManyRequests(rateLimitHeaders(ipResult, IP_RATE_LIMIT.limit));
  }

  let json: unknown;
  try {
    json = await readBoundedJson(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        { ok: false, error: "Request body is too large" },
        { status: 413 }
      );
    }
    return NextResponse.json(
      { ok: false, error: "Invalid JSON" },
      { status: 400 }
    );
  }

  const parsed = LoginSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid login request" },
      { status: 400 }
    );
  }

  const { type, identifier, password } = parsed.data;
  const normalizedIdentifier =
    type === "email"
      ? identifier.toLowerCase()
      : phoneDigits(identifier).slice(-10);
  if (type === "phone" && normalizedIdentifier.length !== 10) {
    return NextResponse.json(
      { ok: false, error: "Invalid login request" },
      { status: 400 }
    );
  }
  const identifierResult = await rateLimit(
    `password-login:identifier:${type}:${normalizedIdentifier}`,
    IDENTIFIER_RATE_LIMIT
  );
  if (!identifierResult.ok) {
    return tooManyRequests(
      rateLimitHeaders(identifierResult, IDENTIFIER_RATE_LIMIT.limit)
    );
  }

  try {
    let email = normalizedIdentifier;
    if (type === "phone") {
      const profiles = await findProfilesByPhone(normalizedIdentifier);
      if (profiles.length !== 1 || !profiles[0]?.email) {
        return invalidCredentials();
      }
      email = profiles[0].email.toLowerCase().trim();
    }

    const supabase = await createSupabaseServer();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      if (error) {
        console.warn("[password-login] authentication rejected", {
          status: error.status,
          code: error.code,
        });
      }
      return invalidCredentials();
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[password-login] unexpected failure:", error);
    return NextResponse.json(
      { ok: false, error: "Unable to sign in right now" },
      { status: 503 }
    );
  }
}
