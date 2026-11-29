"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { currencyOptions, DEFAULT_CURRENCY, isForeignCurrency } from "@/lib/billing/currencies";
import { formatDate } from "../format";
import type { ExchangeRateLookup } from "../hooks";

const CURRENCY_OPTIONS = currencyOptions().map((c) => ({
  value: c.value,
  label: c.label,
  keywords: c.keywords,
}));

const fieldClass =
  "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

/**
 * Currency picker and INR exchange-rate input for the document editor.
 * For foreign currencies, fetches the latest RBI/FBIL or Frankfurter v2 rate
 * while letting the user override it manually (e.g. CBIC customs or bank rate).
 */
export function CurrencyFields({
  currency,
  onCurrencyChange,
  exchangeRate,
  onExchangeRateChange,
  rateInfo,
  rateError,
  loadingRate,
  onRefreshRate,
  currencyLocked,
  rateLocked,
  label,
}: {
  currency: string;
  onCurrencyChange: (next: string) => void;
  exchangeRate: string;
  onExchangeRateChange: (next: string) => void;
  rateInfo: ExchangeRateLookup | null;
  rateError: string | null;
  loadingRate: boolean;
  onRefreshRate: () => void;
  currencyLocked: boolean;
  rateLocked: boolean;
  label: string;
}) {
  const foreign = isForeignCurrency(currency);
  const sourceLabel =
    rateInfo?.source === "fbil"
      ? `RBI / FBIL reference rate (${formatDate(rateInfo.date)})`
      : rateInfo?.source === "frankfurter"
        ? `Frankfurter reference rate (${formatDate(rateInfo.date)})`
        : null;

  return (
    <div className="col-span-2 grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-medium">
        Currency
        <SearchableSelect
          className={fieldClass}
          value={currency}
          disabled={currencyLocked}
          onValueChange={onCurrencyChange}
          options={CURRENCY_OPTIONS}
          searchPlaceholder="Search currency (USD, EUR, INR…)"
        />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          {currencyLocked
            ? `Kept as ${currency}. Cancel this ${label.toLowerCase()} to use another currency.`
            : foreign
              ? "GST reports & books convert this to INR at the rate on the right."
              : "Switch for foreign-currency invoices (rates via Frankfurter / RBI)."}
        </span>
      </label>

      {foreign && (
        <label className="block text-sm font-medium">
          Exchange rate (1 {currency} = ₹)
          <div className="mt-1 flex items-center gap-1.5">
            <Input
              className="tabular-nums"
              inputMode="decimal"
              placeholder="e.g. 92.97"
              value={exchangeRate}
              disabled={rateLocked}
              onChange={(e) => onExchangeRateChange(e.target.value)}
            />
            {!rateLocked && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Fetch RBI / Frankfurter rate"
                aria-label="Fetch exchange rate"
                disabled={loadingRate}
                onClick={onRefreshRate}
              >
                {loadingRate ? <LoadingSpinner size="sm" /> : <RefreshCw className="h-4 w-4" />}
              </Button>
            )}
          </div>
          <span
            className={`mt-1 block text-xs font-normal ${rateError ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
          >
            {rateLocked
              ? "Follows the invoice."
              : loadingRate
                ? "Fetching rate from Frankfurter API…"
                : rateError
                  ? `${rateError} Enter the rate manually.`
                  : sourceLabel
                    ? `${sourceLabel} · editable`
                    : `Rate in ${DEFAULT_CURRENCY} per 1 ${currency}.`}
          </span>
        </label>
      )}
    </div>
  );
}
