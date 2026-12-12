import { Webhook } from "npm:standardwebhooks@1.0.0";

const MSG91_AUTH_KEY = Deno.env.get("MSG91_AUTH_KEY");
const MSG91_SENDER = Deno.env.get("MSG91_SENDER") ?? "SMSIND";
/** MSG91 OTP template id from Dashboard → OTP → Templates (not the Widget ID). */
const MSG91_TEMPLATE_ID = Deno.env.get("MSG91_TEMPLATE_ID")?.trim();
// Supabase may provide secret as "v1,whsec_<base64>" - standardwebhooks expects "whsec_<base64>"
const rawSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
const SEND_SMS_HOOK_SECRET = rawSecret?.replace(/^v1,/, "").trim() || undefined;
const MAX_SMS_WEBHOOK_BYTES = 16 * 1024;

interface SmsHookPayload {
  user: { phone?: string };
  sms: { otp: string };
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
  if (!MSG91_AUTH_KEY) {
    return {
      ok: false,
      error: "MSG91_AUTH_KEY not configured. Set it in Supabase secrets.",
    };
  }

  if (!MSG91_TEMPLATE_ID) {
    const err =
      "MSG91_TEMPLATE_ID is not configured. Set it in Supabase Edge secrets to your OTP template id (Dashboard → OTP → Templates). Widget ID is not a template id.";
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

  let res: Response;
  let text: string;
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
    return { ok: false, error: `Network error: ${msg}` };
  }

  let data: { type?: string; message?: string; request_id?: string };
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: text?.slice(0, 200) || `HTTP ${res.status}` };
  }

  const requestId = data.request_id ?? data.message ?? null;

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

async function readBoundedText(request: Request): Promise<string | null> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_SMS_WEBHOOK_BYTES) {
    return null;
  }

  const reader = request.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_SMS_WEBHOOK_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    if (!SEND_SMS_HOOK_SECRET) {
      console.error("SEND_SMS_HOOK_SECRET is not configured");
      return jsonResponse({ error: "SMS webhook is not configured" }, 503);
    }

    const payload = await readBoundedText(req);
    if (payload === null) {
      return jsonResponse({ error: "Request body is too large" }, 413);
    }
    const headers = Object.fromEntries(req.headers.entries());

    let user: SmsHookPayload["user"];
    let sms: SmsHookPayload["sms"];

    try {
      const wh = new Webhook(SEND_SMS_HOOK_SECRET);
      const verified = wh.verify(payload, headers) as SmsHookPayload;
      user = verified.user;
      sms = verified.sms;
    } catch {
      return jsonResponse({ error: "Invalid webhook signature" }, 401);
    }

    if (!user?.phone || !sms?.otp) {
      return jsonResponse({ error: "Missing phone or OTP in payload" }, 400);
    }

    const result = await sendMsg91Sms(user.phone, sms.otp);

    if (result.ok) {
      return new Response(
        JSON.stringify({ message: "SMS sent successfully." }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    console.error("SMS delivery failed:", {
      error: result.error,
      httpStatus: result.httpStatus,
      msg91Type: result.msg91Type,
      requestId: result.requestId,
    });
    return jsonResponse({ error: "Failed to deliver SMS" }, 500);
  } catch (err) {
    console.error("SMS hook unexpected error:", err);
    return jsonResponse({ error: "Internal server error" }, 500);
  }
});
