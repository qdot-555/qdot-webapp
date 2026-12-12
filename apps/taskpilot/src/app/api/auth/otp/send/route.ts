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

/**
 * POST /api/auth/otp/send
 *
 * Sends a Supabase phone OTP to a registered user. MSG91 delivers the SMS via
 * the Supabase Send SMS hook (sms-hook Edge Function).
 *
 * Request body: { phone: string }
 * Responses:
 *   - 200 { ok: true }
 *   - 400 { ok: false, error }
 *   - 404 { ok: false, code: "not_registered", error }
 *   - 409 { ok: false, code: "duplicate_phone", error }
 *   - 429 rate limited
 *   - 503 Supabase not configured
 */

const SendSchema = z.object({
  phone: z.string().min(1, "Phone number is required"),
});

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
  const ipResult = rateLimit(`otp-send:ip:${ip}`, IP_RATE_LIMIT);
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
    const phoneResult = rateLimit(`otp-send:phone:${phoneKey}`, PHONE_RATE_LIMIT);
    if (!phoneResult.ok) {
      return tooManyRequests(
        rateLimitHeaders(phoneResult, PHONE_RATE_LIMIT.limit)
      );
    }
  }

  const matchingProfiles = await findProfilesByPhone(phone);
  if (matchingProfiles.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "not_registered",
        error: "This phone number is not registered.",
      },
      { status: 404 }
    );
  }

  if (matchingProfiles.length > 1) {
    console.warn(
      "[api/auth/otp/send] duplicate phone profiles:",
      matchingProfiles.map((p) => p.userId)
    );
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

  const profile = matchingProfiles[0];
  if (!profile.userId) {
    return NextResponse.json(
      {
        ok: false,
        code: "not_registered",
        error: "This phone number is not registered.",
      },
      { status: 404 }
    );
  }

  const sync = await syncPhoneToSupabaseAuth(profile.userId, phone);
  if (!sync.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: sync.error ?? "Failed to prepare phone login",
      },
      { status: 503 }
    );
  }

  const e164Phone = normalizePhoneForE164(phone);

  let supabase;
  try {
    supabase = createSupabaseAnon();
  } catch (err) {
    console.error("[api/auth/otp/send] Supabase not configured", err);
    return NextResponse.json(
      { ok: false, error: "Authentication service is not configured" },
      { status: 503 }
    );
  }

  const { error } = await supabase.auth.signInWithOtp({
    phone: e164Phone,
    options: { shouldCreateUser: false },
  });

  if (error) {
    console.error("[api/auth/otp/send] signInWithOtp failed:", error.message);
    // Supabase often surfaces SMS-hook failures as message "{}" with status 500.
    const rawMessage = error.message?.trim() ?? "";
    const status = (error as { status?: number }).status;
    let friendly =
      !rawMessage || rawMessage === "{}"
        ? status === 500
          ? "SMS hook failed. Set MSG91_TEMPLATE_ID in Supabase Edge secrets to your OTP template id (MSG91 → OTP → Templates), not the Widget ID."
          : "Failed to send OTP. Please try again."
        : rawMessage;

    return NextResponse.json(
      {
        ok: false,
        error: friendly,
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true });
}
