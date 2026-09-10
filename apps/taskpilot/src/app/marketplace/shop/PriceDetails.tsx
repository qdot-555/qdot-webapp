"use client";

import { formatCurrency } from "@/lib/format-currency";
import { cartTotals, type CartLine } from "./cart-math";

interface PriceDetailsProps {
  lines: CartLine[];
  /** The button that moves the buyer on, if this panel is where they do that. */
  children?: React.ReactNode;
}

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "muted" | "good";
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={tone === "muted" ? "text-muted-foreground" : ""}>{label}</dt>
      <dd
        className={`tabular-nums ${
          tone === "good" ? "font-semibold text-emerald-700 dark:text-emerald-400" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * What the order comes to, broken down the way a shop breaks it down.
 *
 * The same panel on the cart and on the checkout, so the figure a buyer agreed to
 * on one page is the figure they see on the next — nothing appears at the last
 * step that was not already there.
 *
 * Delivery is free because there is no courier rate card to price it from.
 * Inventing one would be a number on the buyer's bill that nobody can explain, so
 * it is stated as free and means it.
 *
 * There is no "you will save ₹X" line for the same reason. A seller's discount
 * comes off the invoice they raise, not off these figures, so a saving totalled up
 * here would be one the buyer is not in fact getting at this till.
 */
export default function PriceDetails({ lines, children }: PriceDetailsProps) {
  const totals = cartTotals(lines);

  return (
    <section
      aria-label="Price details"
      className="overflow-hidden rounded-xl border bg-card shadow-elevation-1"
    >
      <h2 className="border-b px-4 py-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
        Price details
      </h2>

      <dl className="space-y-2 px-4 py-3 text-sm">
        <Row
          label={`Price (${totals.items} ${totals.items === 1 ? "item" : "items"})`}
          value={formatCurrency(totals.taxable)}
          tone="muted"
        />
        <Row label="Tax" value={formatCurrency(totals.tax)} tone="muted" />
        <Row label="Delivery" value="Free" tone="good" />

        <div className="flex items-baseline justify-between gap-3 border-t border-dashed pt-2.5">
          <dt className="text-base font-semibold">Total amount</dt>
          <dd className="font-display slashed-zero text-base font-extrabold tabular-nums">
            {formatCurrency(totals.total)}
          </dd>
        </div>
      </dl>

      {children && <div className="border-t px-4 py-3">{children}</div>}
    </section>
  );
}
