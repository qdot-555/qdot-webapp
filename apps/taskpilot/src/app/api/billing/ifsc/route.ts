import { NextRequest, NextResponse } from "next/server";
import { rateLimit, rateLimitHeaders } from "@/lib/auth/rate-limit";
import { billingError, requireBillingContext } from "@/lib/billing/server";
import { lookupIfsc, normalizeIfsc } from "@/lib/billing/ifsc";

const RATE = { limit: 30, windowMs: 60_000 };

/**
 * GET /api/billing/ifsc?code=SBIN0000813 — the bank and branch for an IFSC,
 * used to fill in the bank details in billing settings.
 */
export async function GET(request: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const code = normalizeIfsc(request.nextUrl.searchParams.get("code"));
  if (!code) return billingError("Enter a valid IFSC, like SBIN0000813", 400);

  const limited = await rateLimit(`billing:ifsc:${ctx.userId}`, RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many lookups. Wait a minute and try again." },
      { status: 429, headers: rateLimitHeaders(limited, RATE.limit) }
    );
  }

  try {
    const result = await lookupIfsc(code);
    if (!result.found) return billingError("No bank branch found for this IFSC", 404);
    return NextResponse.json({ ok: true, ...result.branch });
  } catch (e) {
    console.error("Billing: IFSC lookup failed:", e);
    return billingError("Could not look up the IFSC right now", 502);
  }
}
