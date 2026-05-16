import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findProfileByPhone, phoneDigits } from "@/lib/auth/profile-lookup";
import {
  extractClientIp,
  hashKey,
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";

const LookupSchema = z.object({
  phoneNumber: z.string().min(1, "Phone number is required"),
});

/**
 * POST /api/auth/lookup-email
 *
 * Resolves a registered user's email address from their phone number so the
 * phone-number + password login form can call Supabase's email/password
 * sign-in API.
 *
 * Security note: this endpoint discloses whether a phone is registered (and
 * the associated email) without prior authentication. That is an unavoidable
 * consequence of supporting the legacy phone+password sign-in UX. To make
 * enumeration expensive, we apply a fixed-window rate limit per client IP
 * and per phone number. Plan to retire this endpoint once all users have
 * migrated to the OTP flow, or move sign-in entirely server-side so the
 * email never needs to be returned to the browser.
 *
 * Request body:
 *   - phoneNumber: string - The phone number to look up
 *
 * Response:
 *   - 200 { ok: true,  email }            - found
 *   - 400 { ok: false, error }            - bad input
 *   - 404 { ok: false, error }            - phone not registered
 *   - 429 { ok: false, error }            - rate limited
 *   - 500 { ok: false, error }            - lookup failure
 */

const IP_RATE_LIMIT: RateLimitOptions = { limit: 20, windowMs: 60_000 };
const PHONE_RATE_LIMIT: RateLimitOptions = { limit: 5, windowMs: 60_000 };

function tooManyRequests(headers: Record<string, string>) {
  return NextResponse.json(
    { ok: false, error: "Too many requests, please try again shortly" },
    { status: 429, headers }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const ipResult = rateLimit(`lookup-email:ip:${ip}`, IP_RATE_LIMIT);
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

  const parse = LookupSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  // Key the phone limiter on the last 10 digits so any reformat of the same
  // number collapses to the same bucket. Hash so we never hold raw PII in
  // memory beyond the lifetime of this request.
  const last10 = phoneDigits(parse.data.phoneNumber).slice(-10);
  if (last10.length === 10) {
    const phoneKey = await hashKey(last10);
    const phoneResult = rateLimit(
      `lookup-email:phone:${phoneKey}`,
      PHONE_RATE_LIMIT
    );
    if (!phoneResult.ok) {
      return tooManyRequests(
        rateLimitHeaders(phoneResult, PHONE_RATE_LIMIT.limit)
      );
    }
  }

  try {
    const profile = await findProfileByPhone(parse.data.phoneNumber);
    if (profile) {
      return NextResponse.json({ ok: true, email: profile.email });
    }
    return NextResponse.json(
      { ok: false, error: "Phone number not registered" },
      { status: 404 }
    );
  } catch (error) {
    console.error("Error looking up email by phone:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to lookup email" },
      { status: 500 }
    );
  }
}
