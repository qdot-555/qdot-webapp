import { Webhook } from "npm:standardwebhooks@1.0.0";

const MSG91_AUTH_KEY = Deno.env.get("MSG91_AUTH_KEY");
const MSG91_SENDER = Deno.env.get("MSG91_SENDER") ?? "SMSIND";
// Supabase may provide secret as "v1,whsec_<base64>" - standardwebhooks expects "whsec_<base64>"
const rawSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
const SEND_SMS_HOOK_SECRET = rawSecret?.replace(/^v1,/, "") || undefined;

interface SmsHookPayload {
  user: { phone?: string };
  sms: { otp: string };
}

async function sendMsg91Sms(
  phone: string,
  otp: string
): Promise<{ ok: boolean; error?: string }> {
  if (!MSG91_AUTH_KEY) {
    return { ok: false, error: "MSG91_AUTH_KEY not configured. Set it in Supabase secrets." };
  }

  // Strip + and non-digits for MSG91 (e.g. +91 98765 43210 -> 919876543210)
  const mobile = phone.replace(/\D/g, "");
  if (!mobile || mobile.length < 10) {
    return { ok: false, error: `Invalid phone number: ${phone}` };
  }

  const url = new URL("https://api.msg91.com/api/sendotp.php");
  url.searchParams.set("authkey", MSG91_AUTH_KEY);
  url.searchParams.set("mobile", mobile);
  url.searchParams.set("otp", otp);
  url.searchParams.set("sender", MSG91_SENDER);
  // Omit message to use MSG91 default "Your verification code is ##OTP##." - custom message caused "Message doesn't contain otp"
  url.searchParams.set("otp_expiry", "10");

  let res: Response;
  let text: string;
  try {
    res = await fetch(url.toString());
    text = await res.text();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("MSG91 fetch failed:", msg);
    return { ok: false, error: `Network error: ${msg}` };
  }

  let data: { type?: string; message?: string };
  try {
    data = JSON.parse(text);
  } catch {
    console.error("MSG91 non-JSON response:", res.status, text?.slice(0, 500));
    return { ok: false, error: text?.slice(0, 200) || `HTTP ${res.status}` };
  }

  if (data.type === "success") {
    // data.message contains MSG91 request ID - useful for delivery reports in dashboard
    const masked = mobile.length > 4 ? "*".repeat(mobile.length - 4) + mobile.slice(-4) : "****";
    console.log("MSG91 OTP sent | request_id:", data.message, "| phone:", masked);
    return { ok: true };
  }

  // MSG91 error codes: 207=invalid auth key, 203=invalid sender, 202=invalid mobile, 301=insufficient balance, 306=route unavailable
  const errMsg = data.message || text || `HTTP ${res.status}`;
  const maskedPhone = mobile.length > 4 ? "*".repeat(mobile.length - 4) + mobile.slice(-4) : "****";
  console.error("MSG91 API error:", errMsg, "| phone:", maskedPhone, "| sender:", MSG91_SENDER);
  return { ok: false, error: errMsg };
}

function jsonResponse(body: object, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  try {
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
        console.error("Webhook verification failed:", err);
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
      return new Response(JSON.stringify({ message: "SMS sent successfully." }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return jsonResponse(
      {
        error: result.error,
        hint: "Check MSG91_AUTH_KEY, MSG91_SENDER (DLT-approved), and MSG91 account balance. See Edge Function logs for details.",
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
