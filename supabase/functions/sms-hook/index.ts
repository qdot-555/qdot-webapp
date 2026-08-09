import { Webhook } from "npm:standardwebhooks@1.0.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const MSG91_AUTH_KEY = Deno.env.get("MSG91_AUTH_KEY");
const MSG91_SENDER = Deno.env.get("MSG91_SENDER") ?? "SMSIND";
/** MSG91 OTP template id from Dashboard → OTP → Templates (not the Widget ID). */
const MSG91_TEMPLATE_ID = Deno.env.get("MSG91_TEMPLATE_ID")?.trim();
// Supabase may provide secret as "v1,whsec_<base64>" - standardwebhooks expects "whsec_<base64>"
const rawSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
const SEND_SMS_HOOK_SECRET = rawSecret?.replace(/^v1,/, "") || undefined;

async function persistDebugEvent(
  location: string,
  message: string,
  data: Record<string, unknown>
) {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) {
      console.error("otp_debug_events: missing SUPABASE_URL or SERVICE_ROLE_KEY");
      return;
    }
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await supabase.from("otp_debug_events").insert({
      session_id: "e812d4",
      location,
      message,
      data,
    });
    if (error) {
      console.error("otp_debug_events insert failed:", error.message);
    }
  } catch (err) {
    console.error(
      "otp_debug_events persist error:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

interface SmsHookPayload {
  user: { phone?: string };
  sms: { otp: string };
}

function keyFingerprint(key: string | undefined): {
  present: boolean;
  len: number;
  last4: string | null;
} {
  if (!key) return { present: false, len: 0, last4: null };
  return { present: true, len: key.length, last4: key.slice(-4) };
}

function maskPhone(mobile: string): string {
  return mobile.length > 4
    ? "*".repeat(mobile.length - 4) + mobile.slice(-4)
    : "****";
}

async function sendMsg91Sms(
  phone: string,
  otp: string
): Promise<{
  ok: boolean;
  error?: string;
  requestId?: string;
  httpStatus?: number;
  msg91Type?: string;
}> {
  const keyFp = keyFingerprint(MSG91_AUTH_KEY);
  // #region agent log
  console.log(
    JSON.stringify({
      sessionId: "e812d4",
      hypothesisId: "H7",
      location: "sms-hook:sendMsg91Sms:entry",
      message: "sendMsg91Sms entered",
      data: {
        keyFp,
        sender: MSG91_SENDER,
        hasTemplateId: !!MSG91_TEMPLATE_ID,
        templateIdLen: MSG91_TEMPLATE_ID?.length ?? 0,
        phoneMasked: maskPhone(phone.replace(/\D/g, "")),
        otpLen: otp?.length ?? 0,
      },
    })
  );
  // #endregion

  if (!MSG91_AUTH_KEY) {
    return {
      ok: false,
      error: "MSG91_AUTH_KEY not configured. Set it in Supabase secrets.",
    };
  }

  if (!MSG91_TEMPLATE_ID) {
    const err =
      "MSG91_TEMPLATE_ID is not configured. Set it in Supabase Edge secrets to your OTP template id (Dashboard → OTP → Templates). Widget ID is not a template id.";
    // #region agent log
    await persistDebugEvent("sms-hook:missing_template_id", err, {
      hypothesisId: "H7",
      keyFp,
    });
    // #endregion
    return { ok: false, error: err };
  }

  const mobile = phone.replace(/\D/g, "");
  if (!mobile || mobile.length < 10) {
    return { ok: false, error: `Invalid phone number: ${phone}` };
  }

  // v5 Send OTP — requires a real MSG91 OTP template (DLT-mapped in India)
  const url = new URL("https://control.msg91.com/api/v5/otp");
  url.searchParams.set("template_id", MSG91_TEMPLATE_ID);
  url.searchParams.set("mobile", mobile);
  url.searchParams.set("otp", otp);
  url.searchParams.set("otp_expiry", "10");
  if (MSG91_SENDER) {
    url.searchParams.set("sender", MSG91_SENDER);
  }

  const safeUrl = new URL(url.toString());
  safeUrl.searchParams.set("otp", `len:${otp.length}`);

  // #region agent log
  const startedPayload = {
    hypothesisId: "H7",
    endpoint: "https://control.msg91.com/api/v5/otp",
    safeUrl: safeUrl.toString(),
    keyFp,
    sender: MSG91_SENDER,
    templateIdSuffix: MSG91_TEMPLATE_ID.slice(-6),
    phoneMasked: maskPhone(mobile),
  };
  console.log(
    JSON.stringify({
      sessionId: "e812d4",
      location: "sms-hook:msg91_fetch_started",
      message: "About to fetch MSG91 v5 OTP API",
      data: startedPayload,
    })
  );
  await persistDebugEvent(
    "sms-hook:msg91_fetch_started",
    "About to fetch MSG91 v5 OTP API",
    startedPayload
  );
  // #endregion

  let res: Response;
  let text: string;
  const fetchStartedAt = Date.now();
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      headers: {
        authkey: MSG91_AUTH_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    text = await res.text();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await persistDebugEvent("sms-hook:msg91_fetch_network_error", msg, {
      hypothesisId: "H5",
      elapsedMs: Date.now() - fetchStartedAt,
    });
    return { ok: false, error: `Network error: ${msg}` };
  }

  let data: { type?: string; message?: string; request_id?: string };
  try {
    data = JSON.parse(text);
  } catch {
    await persistDebugEvent("sms-hook:msg91_fetch_non_json", "non-JSON", {
      hypothesisId: "H5",
      httpStatus: res.status,
      bodyPreview: text?.slice(0, 200),
    });
    return { ok: false, error: text?.slice(0, 200) || `HTTP ${res.status}` };
  }

  const requestId = data.request_id ?? data.message ?? null;
  // #region agent log
  const completedPayload = {
    hypothesisId: "H7",
    httpStatus: res.status,
    msg91Type: data.type ?? null,
    requestId,
    keyFp,
    sender: MSG91_SENDER,
    templateIdSuffix: MSG91_TEMPLATE_ID.slice(-6),
    phoneMasked: maskPhone(mobile),
    elapsedMs: Date.now() - fetchStartedAt,
    // surface common DLT wording without dumping full body
    messagePreview:
      typeof data.message === "string" ? data.message.slice(0, 120) : null,
  };
  console.log(
    JSON.stringify({
      sessionId: "e812d4",
      location: "sms-hook:msg91_fetch_completed",
      message: "MSG91 v5 OTP responded",
      data: completedPayload,
    })
  );
  await persistDebugEvent(
    "sms-hook:msg91_fetch_completed",
    "MSG91 v5 OTP responded",
    completedPayload
  );
  // #endregion

  if (data.type === "success") {
    return {
      ok: true,
      requestId: requestId ?? undefined,
      httpStatus: res.status,
      msg91Type: data.type,
    };
  }

  const errMsg =
    (typeof data.message === "string" && data.message) ||
    text ||
    `HTTP ${res.status}`;
  return {
    ok: false,
    error: errMsg,
    httpStatus: res.status,
    msg91Type: data.type,
    requestId: requestId ?? undefined,
  };
}

function jsonResponse(body: object, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  try {
    // #region agent log
    console.log(
      JSON.stringify({
        sessionId: "e812d4",
        hypothesisId: "H2,H7",
        location: "sms-hook:request_received",
        message: "SMS hook invoked by Supabase",
        data: {
          method: req.method,
          hasWebhookSecret: !!SEND_SMS_HOOK_SECRET,
          hasTemplateId: !!MSG91_TEMPLATE_ID,
          keyFp: keyFingerprint(MSG91_AUTH_KEY),
        },
      })
    );
    // #endregion

    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    const payload = await req.text();
    const headers = Object.fromEntries(req.headers.entries());

    let user: SmsHookPayload["user"];
    let sms: SmsHookPayload["sms"];

    if (SEND_SMS_HOOK_SECRET) {
      try {
        const wh = new Webhook(SEND_SMS_HOOK_SECRET);
        const verified = wh.verify(payload, headers) as SmsHookPayload;
        user = verified.user;
        sms = verified.sms;
      } catch (err) {
        console.error(
          JSON.stringify({
            sessionId: "e812d4",
            hypothesisId: "H3",
            location: "sms-hook:webhook_verify_failed",
            message: "Webhook verification failed — MSG91 fetch will NOT run",
            data: {
              error: err instanceof Error ? err.message : String(err),
            },
          })
        );
        return jsonResponse({ error: "Invalid webhook signature" }, 401);
      }
    } else {
      try {
        const body = JSON.parse(payload) as SmsHookPayload;
        user = body.user;
        sms = body.sms;
      } catch (err) {
        console.error("Invalid payload:", err);
        return jsonResponse({ error: "Invalid JSON payload" }, 400);
      }
    }

    if (!user?.phone || !sms?.otp) {
      return jsonResponse({ error: "Missing phone or OTP in payload" }, 400);
    }

    const result = await sendMsg91Sms(user.phone, sms.otp);

    if (result.ok) {
      return new Response(
        JSON.stringify({
          message: "SMS sent successfully.",
          debug: {
            sessionId: "e812d4",
            msg91Called: true,
            requestId: result.requestId ?? null,
            keyFp: keyFingerprint(MSG91_AUTH_KEY),
            httpStatus: result.httpStatus ?? null,
            msg91Type: result.msg91Type ?? null,
            hasTemplateId: !!MSG91_TEMPLATE_ID,
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    return jsonResponse(
      {
        error: result.error,
        hint: "Set MSG91_TEMPLATE_ID to a valid OTP template (Dashboard → OTP → Templates). Also check MSG91_SENDER (DLT-approved) and wallet credits.",
        debug: {
          sessionId: "e812d4",
          msg91Called: result.httpStatus != null,
          requestId: result.requestId ?? null,
          keyFp: keyFingerprint(MSG91_AUTH_KEY),
          httpStatus: result.httpStatus ?? null,
          msg91Type: result.msg91Type ?? null,
          hasTemplateId: !!MSG91_TEMPLATE_ID,
        },
      },
      500
    );
  } catch (err) {
    console.error("SMS hook unexpected error:", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Internal server error" },
      500
    );
  }
});
