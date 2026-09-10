"use client";

import { formatCurrency } from "@/lib/format-currency";
import { cn } from "@/lib/utils";

/**
 * The parts of a formatted amount, so the rupees can be set large and the symbol
 * and paise small — the way every Indian storefront prints a price.
 *
 * Read off the formatted string rather than the number, so the grouping stays
 * whatever `Intl` decided for en-IN (₹1,60,000.00, not ₹160,000.00).
 */
function parts(amount: number) {
  const formatted = formatCurrency(amount);
  const match = /^(\D*)([\d,]+)(?:\.(\d+))?$/.exec(formatted);
  if (!match) return { symbol: "", rupees: formatted, paise: "", formatted };
  return {
    symbol: match[1],
    rupees: match[2],
    // Whole rupees are the common case here, and a superscript "00" on every
    // price is noise, so the paise only appear when there are some.
    paise: match[3] && Number(match[3]) > 0 ? match[3] : "",
    formatted,
  };
}

interface PriceTagProps {
  /** What the buyer pays. */
  amount: number;
  /** "per NOS", or "each" when the seller set no unit. */
  per?: string;
  size?: "md" | "lg";
  className?: string;
}

/**
 * A price as a shop prints one: the rupees large, the symbol and the paise small.
 *
 * The whole amount is on the wrapper as its label, so it is read out as one
 * price — "₹1,299" — rather than as the three pieces it is drawn from.
 *
 * There is no struck-through price here. A record holds one price, so a higher
 * one to cross out would have to be invented, and an invented M.R.P. is the one
 * number on a price tag a buyer cannot check. The seller's discount is stated
 * separately, in the words the seller set it in.
 */
export default function PriceTag({
  amount,
  per,
  size = "md",
  className,
}: PriceTagProps) {
  const { symbol, rupees, paise, formatted } = parts(amount);

  return (
    <span className={cn("flex flex-wrap items-baseline gap-x-1.5", className)}>
      <span
        aria-label={formatted}
        className="font-display slashed-zero inline-flex items-start font-extrabold tabular-nums"
      >
        <span
          aria-hidden
          className={cn(
            "self-start leading-none",
            size === "lg" ? "mt-1 text-base" : "mt-0.5 text-xs"
          )}
        >
          {symbol}
        </span>
        <span
          aria-hidden
          className={cn("leading-none", size === "lg" ? "text-4xl" : "text-2xl")}
        >
          {rupees}
        </span>
        {paise && (
          <span
            aria-hidden
            className={cn(
              "self-start leading-none",
              size === "lg" ? "mt-1 text-base" : "mt-0.5 text-xs"
            )}
          >
            {paise}
          </span>
        )}
      </span>

      {per && (
        <span className="text-xs font-medium text-muted-foreground">{per}</span>
      )}
    </span>
  );
}
