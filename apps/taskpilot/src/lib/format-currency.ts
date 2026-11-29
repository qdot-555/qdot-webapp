/** Currency and number formatting helpers for billing and catalogue amounts. */

import { DEFAULT_CURRENCY, normalizeCurrencyCode } from "@/lib/billing/currencies";

const currencyFormatters = new Map<string, Intl.NumberFormat>();
const decimalFormatters = new Map<string, Intl.NumberFormat>();

function localeForCurrency(code: string): string {
  return code === DEFAULT_CURRENCY ? "en-IN" : "en-US";
}

function getCurrencyFormatter(code: string): Intl.NumberFormat {
  let fmt = currencyFormatters.get(code);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(localeForCurrency(code), {
        style: "currency",
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    } catch {
      fmt = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: DEFAULT_CURRENCY,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
    currencyFormatters.set(code, fmt);
  }
  return fmt;
}

function getDecimalFormatter(code: string): Intl.NumberFormat {
  let fmt = decimalFormatters.get(code);
  if (!fmt) {
    fmt = new Intl.NumberFormat(localeForCurrency(code), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    decimalFormatters.set(code, fmt);
  }
  return fmt;
}

/**
 * Format an amount in the given ISO currency (defaults to INR). Accepts the
 * decimal strings we persist as well as numbers; returns the input unchanged
 * when it is not a finite number so partially-entered or malformed values still render.
 */
export function formatCurrency(value: string | number | null | undefined, currency: string = DEFAULT_CURRENCY): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  const code = normalizeCurrencyCode(currency);
  return getCurrencyFormatter(code).format(n);
}

/** Same as {@link formatCurrency} but without the currency symbol. */
export function formatDecimal(value: string | number | null | undefined, currency: string = DEFAULT_CURRENCY): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  return getDecimalFormatter(normalizeCurrencyCode(currency)).format(n);
}
