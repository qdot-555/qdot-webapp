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
    // #region agent log
    fetch("http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Debug-Session-Id": "e812d4",
      },
      body: JSON.stringify({
        sessionId: "e812d4",
        runId: "pre-fix",
        hypothesisId: "H1",
        location: "otp/send/route.ts:sync-failed",
        message: "OTP send aborted before signInWithOtp (sync failed)",
        data: {
          phoneLast4: last10.slice(-4),
          syncOk: false,
          syncError: sync.error ?? null,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion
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

  // #region agent log
  const localMsg91Key = process.env.MSG91_AUTH_KEY ?? "";
  fetch("http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": "e812d4",
    },
    body: JSON.stringify({
      sessionId: "e812d4",
      runId: "pre-fix",
      hypothesisId: "H1,H2,H4",
      location: "otp/send/route.ts:before-signInWithOtp",
      message: "About to call supabase.auth.signInWithOtp",
      data: {
        phoneLast4: last10.slice(-4),
        e164Len: e164Phone.length,
        e164Prefix: e164Phone.slice(0, 3),
        shouldCreateUser: false,
        localMsg91KeyLen: localMsg91Key.length,
        localMsg91KeyLast4: localMsg91Key
          ? localMsg91Key.slice(-4)
          : null,
        syncOk: true,
      },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

  const { data: otpData, error } = await supabase.auth.signInWithOtp({
    phone: e164Phone,
    options: { shouldCreateUser: false },
  });

  // #region agent log
  fetch("http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": "e812d4",
    },
    body: JSON.stringify({
      sessionId: "e812d4",
      runId: "pre-fix",
      hypothesisId: "H1,H2",
      location: "otp/send/route.ts:after-signInWithOtp",
      message: "signInWithOtp returned",
      data: {
        phoneLast4: last10.slice(-4),
        hasError: !!error,
        errorMessage: error?.message ?? null,
        errorStatus: (error as { status?: number } | null)?.status ?? null,
        errorCode: (error as { code?: string } | null)?.code ?? null,
        // signInWithOtp typically returns empty data on phone OTP; log shape only
        otpDataKeys: otpData ? Object.keys(otpData) : [],
        hasSession: !!otpData?.session,
        hasUser: !!otpData?.user,
      },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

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

    // Prefer the concrete reason persisted by sms-hook when available
    try {
      const { createSupabaseAdmin } = await import("@/lib/supabase/admin");
      const admin = createSupabaseAdmin();
      if (admin) {
        const { data: rows } = await admin
          .from("otp_debug_events")
          .select("location, message")
          .in("location", [
            "sms-hook:missing_template_id",
            "sms-hook:msg91_api_error",
            "sms-hook:msg91_balance_blocked",
          ])
          .order("created_at", { ascending: false })
          .limit(1);
        if (rows?.[0]?.message) {
          friendly = String(rows[0].message);
        }
      }
    } catch {
      // keep friendly fallback
    }

    // #region agent log
    fetch("http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Debug-Session-Id": "e812d4",
      },
      body: JSON.stringify({
        sessionId: "e812d4",
        runId: "pre-fix",
        hypothesisId: "H7",
        location: "otp/send/route.ts:signInWithOtp-error-mapped",
        message: "Mapped opaque Supabase OTP error for UI",
        data: {
          rawMessage,
          status: status ?? null,
          friendlyPreview: friendly.slice(0, 160),
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion

    return NextResponse.json(
      {
        ok: false,
        error: friendly,
      },
      { status: 400 }
    );
  }

  // #region agent log
  // Bridge: pull sms-hook persisted MSG91 evidence (requestId / keyFp) into local debug log
  let hookDebugEvents: unknown[] = [];
  try {
    const { createSupabaseAdmin } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdmin();
    if (admin) {
      // signInWithOtp waits for the SMS hook to complete, so rows should already exist
      const { data: rows } = await admin
        .from("otp_debug_events")
        .select("created_at, location, message, data")
        .eq("session_id", "e812d4")
        .order("created_at", { ascending: false })
        .limit(5);
      hookDebugEvents = rows ?? [];
    }
  } catch {
    hookDebugEvents = [{ error: "failed_to_read_otp_debug_events" }];
  }
  fetch("http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": "e812d4",
    },
    body: JSON.stringify({
      sessionId: "e812d4",
      runId: "pre-fix",
      hypothesisId: "H2,H3,H4,H5",
      location: "otp/send/route.ts:success-with-hook-bridge",
      message: "OTP route 200 + sms-hook debug bridge events",
      data: {
        phoneLast4: last10.slice(-4),
        localMsg91KeyLast4: localMsg91Key
          ? localMsg91Key.slice(-4)
          : null,
        hookDebugEvents,
      },
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion

  return NextResponse.json({ ok: true });
}
