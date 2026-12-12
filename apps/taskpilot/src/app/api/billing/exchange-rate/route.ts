import { NextRequest, NextResponse } from "next/server";
import { rateLimit, rateLimitHeaders } from "@/lib/auth/rate-limit";
import { isSupportedCurrency, normalizeCurrencyCode } from "@/lib/billing/currencies";
import { lookupExchangeRate } from "@/lib/billing/exchange-rate";
import { billingError, requireBillingContext } from "@/lib/billing/server";
import { isIsoDate } from "@/lib/billing/validation";

const RATE = { limit: 60, windowMs: 60_000 };

/**
 * GET /api/billing/exchange-rate?currency=USD&date=2026-11-29
 *
 * Looks up `1 <currency> = X INR` via Frankfurter API v2 (RBI / FBIL reference
 * rate where published, falling back to Frankfurter's general rate).
 */
export async function GET(request: NextRequest) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;

  const rawCurrency = request.nextUrl.searchParams.get("currency");
  if (!rawCurrency || !rawCurrency.trim()) {
    return billingError("Pick a currency code, like USD or EUR.", 400);
  }
  const currency = normalizeCurrencyCode(rawCurrency);
  if (!isSupportedCurrency(currency)) {
    return billingError("Enter a valid 3-letter currency code, like USD or EUR.", 400);
  }

  const rawDate = request.nextUrl.searchParams.get("date")?.trim() || null;
  if (rawDate && !isIsoDate(rawDate)) {
    return billingError("Enter a valid date (YYYY-MM-DD).", 400);
  }

  const limited = await rateLimit(`billing:fx:${ctx.userId}`, RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many exchange rate lookups. Wait a minute and try again." },
      { status: 429, headers: rateLimitHeaders(limited, RATE.limit) }
    );
  }

  try {
    const result = await lookupExchangeRate(currency, rawDate);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("Billing: exchange rate lookup failed:", e);
    return billingError("Could not fetch the exchange rate right now. You can enter it manually.", 502);
  }
}
