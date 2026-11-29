/**
 * Exchange rate lookup via Frankfurter API v2 (https://api.frankfurter.dev/v2).
 *
 * Called from the server only, so the browser never talks to a third party and
 * rates can be cached. For currencies published by FBIL (Financial Benchmarks
 * India — the official RBI reference rate publisher), we query the `fbil`
 * provider endpoint first and fall back to Frankfurter's general endpoint for
 * other currencies or earlier dates.
 */

import { DEFAULT_CURRENCY, isFbilCurrency, isSupportedCurrency, normalizeCurrencyCode } from "./currencies";
import { todayIst } from "./types";

const FRANKFURTER_BASE_URL = "https://api.frankfurter.dev/v2";

export type ExchangeRateSource = "fixed" | "fbil" | "frankfurter";

export interface ExchangeRateResult {
  currency: string;
  base: string;
  quote: "INR";
  rate: string;
  date: string;
  source: ExchangeRateSource;
}

const TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_CACHED = 500;
const cache = new Map<string, { result: ExchangeRateResult; expires: number }>();

/** Test hook: clear cached exchange rates. */
export function clearExchangeRateCache() {
  cache.clear();
}

/** Format a positive rate number into a clean decimal string (up to 6 decimal places). */
export function formatExchangeRate(rate: number): string {
  const fixed = rate.toFixed(6);
  const trimmed = fixed.replace(/\.?0+$/, "");
  return trimmed || "1";
}

function parseFrankfurterRate(body: unknown): { date: string; base: string; quote: string; rate: number } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const date = typeof b.date === "string" ? b.date.trim() : "";
  const base = typeof b.base === "string" ? b.base.trim().toUpperCase() : "";
  const quote = typeof b.quote === "string" ? b.quote.trim().toUpperCase() : "";
  const rate = typeof b.rate === "number" ? b.rate : Number(b.rate);
  if (!date || !base || quote !== DEFAULT_CURRENCY || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  return { date, base, quote, rate };
}

async function fetchRateEndpoint(
  url: string,
  fetchImpl: typeof fetch
): Promise<{ status: number; data: { date: string; base: string; quote: string; rate: number } | null }> {
  const res = await fetchImpl(url, {
    signal: AbortSignal.timeout(5000),
    headers: { Accept: "application/json" },
  });
  if (res.status === 404 || res.status === 422) {
    return { status: res.status, data: null };
  }
  if (!res.ok) {
    throw new Error(`Frankfurter API answered ${res.status}`);
  }
  const parsed = parseFrankfurterRate(await res.json().catch(() => null));
  if (!parsed) {
    throw new Error("Frankfurter API sent an unreadable exchange rate response");
  }
  return { status: res.status, data: parsed };
}

/**
 * Look up `1 <currency> = X INR` for `date` (YYYY-MM-DD, optional; defaults to
 * latest). Tries FBIL (RBI reference rate) first for FBIL-quoted currencies,
 * then falls back to Frankfurter's general central-bank rate.
 */
export async function lookupExchangeRate(
  rawCurrency: string,
  date?: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<ExchangeRateResult> {
  const currency = normalizeCurrencyCode(rawCurrency);
  if (!isSupportedCurrency(currency)) {
    throw new Error(`Unsupported currency code: ${rawCurrency}`);
  }
  const cleanDate = date?.trim() || "";
  if (currency === DEFAULT_CURRENCY) {
    return {
      currency: DEFAULT_CURRENCY,
      base: DEFAULT_CURRENCY,
      quote: "INR",
      rate: "1",
      date: cleanDate || todayIst(),
      source: "fixed",
    };
  }

  const cacheKey = `${currency}|${cleanDate || "latest"}`;
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > now) return hit.result;

  const qs = cleanDate ? `?date=${encodeURIComponent(cleanDate)}` : "";
  const pair = `${encodeURIComponent(currency)}/INR${qs}`;

  let result: ExchangeRateResult | null = null;

  if (isFbilCurrency(currency)) {
    const fbilRes = await fetchRateEndpoint(`${FRANKFURTER_BASE_URL}/providers/fbil/rate/${pair}`, fetchImpl);
    if (fbilRes.data) {
      result = {
        currency,
        base: fbilRes.data.base,
        quote: "INR",
        rate: formatExchangeRate(fbilRes.data.rate),
        date: fbilRes.data.date,
        source: "fbil",
      };
    }
  }

  if (!result) {
    const generalRes = await fetchRateEndpoint(`${FRANKFURTER_BASE_URL}/rate/${pair}`, fetchImpl);
    if (generalRes.data) {
      result = {
        currency,
        base: generalRes.data.base,
        quote: "INR",
        rate: formatExchangeRate(generalRes.data.rate),
        date: generalRes.data.date,
        source: "frankfurter",
      };
    }
  }

  if (!result) {
    throw new Error(`No exchange rate found for ${currency} to INR`);
  }

  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
  cache.set(cacheKey, { result, expires: now + TTL_MS });
  return result;
}
