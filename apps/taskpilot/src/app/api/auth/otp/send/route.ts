import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findProfilesByPhone,
  normalizePhoneForE164,
  phoneDigits,
} from "@/lib/auth/profile-lookup";
import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import {
  extractClientIp,
  hashKey,
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import { createSupabaseAnon } from "@/lib/supabase/anon";
import {
  readBoundedJson,
  RequestBodyTooLargeError,
} from "@/lib/http/bounded-body";

/**
 * POST /api/auth/otp/send
 *
 * Sends a Supabase phone OTP to a registered user. MSG91 delivers the SMS via
 * the Supabase Send SMS hook (sms-hook Edge Function).
 *
 * Request body: { phone: string }
 * Unknown, duplicate, and registered numbers all receive the same success
 * response to avoid exposing account existence.
 */

const SendSchema = z.object({
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .max(32)
    .refine((value) => phoneDigits(value).length >= 10, "Invalid phone number"),
});

const IP_RATE_LIMIT: RateLimitOptions = { limit: 20, windowMs: 60_000 };
const PHONE_RATE_LIMIT: RateLimitOptions = { limit: 5, windowMs: 60_000 };
const MAX_BODY_BYTES = 8 * 1024;

function tooManyRequests(headers: Record<string, string>) {
  return NextResponse.json(
    { ok: false, error: "Too many requests, please try again shortly" },
    { status: 429, headers }
  );
}

export async function POST(req: NextRequest) {
  const ip = extractClientIp(req);
  const ipResult = await rateLimit(`otp-send:ip:${ip}`, IP_RATE_LIMIT);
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

  const parsed = SendSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid input",
      },
      { status: 400 }
    );
  }

  const phone = parsed.data.phone.trim();
  const last10 = phoneDigits(phone).slice(-10);
  if (last10.length === 10) {
    const phoneKey = await hashKey(last10);
    const phoneResult = await rateLimit(`otp-send:phone:${phoneKey}`, PHONE_RATE_LIMIT);
    if (!phoneResult.ok) {
      return tooManyRequests(
        rateLimitHeaders(phoneResult, PHONE_RATE_LIMIT.limit)
      );
    }
  }

  const matchingProfiles = await findProfilesByPhone(phone);
  if (matchingProfiles.length === 0) {
    return NextResponse.json({ ok: true });
  }

  if (matchingProfiles.length > 1) {
    console.warn(
      "[api/auth/otp/send] duplicate phone profiles:",
      matchingProfiles.length
    );
    return NextResponse.json({ ok: true });
  }

  const profile = matchingProfiles[0];
  if (!profile.userId) {
    return NextResponse.json({ ok: true });
  }

  const sync = await syncPhoneToSupabaseAuth(profile.userId, phone);
  if (!sync.ok) {
    console.error("[api/auth/otp/send] phone sync failed:", sync.error);
    // Keep eligible, duplicate, and unknown phone responses indistinguishable.
    return NextResponse.json({ ok: true });
  }

  const e164Phone = normalizePhoneForE164(phone);

  let supabase;
  try {
    supabase = createSupabaseAnon();
  } catch (err) {
    console.error("[api/auth/otp/send] Supabase not configured", err);
    return NextResponse.json({ ok: true });
  }

  const { error } = await supabase.auth.signInWithOtp({
    phone: e164Phone,
    options: { shouldCreateUser: false },
  });

  if (error) {
    console.error("[api/auth/otp/send] signInWithOtp failed:", {
      status: error.status,
      code: error.code,
    });
    // Provider failures are logged but not returned because this endpoint is
    // intentionally non-enumerable.
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: true });
}
