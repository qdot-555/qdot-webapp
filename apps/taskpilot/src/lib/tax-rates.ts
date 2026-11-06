/**
 * GST rates offered by the Tax % picker, grouped the way the reference product
 * (Swipe) groups them. CGST and SGST are always half the total rate and IGST
 * carries the whole rate, so the breakdown is derived rather than listed.
 */
export const TAX_RATE_GROUPS = [
  { label: "Standard Tax Rates", rates: [0, 5, 18, 40], standard: true },
  { label: "Other Taxes", rates: [0.1, 0.25, 1, 1.5, 3, 7.5, 6], standard: false },
  { label: "Deprecated Taxes", rates: [12, 28], standard: false },
] as const;

/** Rate applied when nothing has been picked yet. */
export const DEFAULT_TAX_RATE = "0";

/** Every selectable rate, as the strings stored on a record. */
export const TAX_RATE_VALUES: string[] = TAX_RATE_GROUPS.flatMap((g) =>
  g.rates.map((r) => String(r))
);

/** Each rate once, as picker options: "18%". */
export const TAX_RATE_OPTIONS = [...new Set(TAX_RATE_VALUES)].map((r) => ({ value: r, label: `${r}%` }));

/** e.g. `18` → "9% CGST & 9% SGST, 18% IGST". */
export function taxBreakdown(rate: number) {
  const half = rate / 2;
  return `${half}% CGST & ${half}% SGST, ${rate}% IGST`;
}

/** To the paise, which is as fine as any of these amounts is ever shown. */
function toPaise(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Split a selling price into the invoice amounts. When the price is tax
 * inclusive the taxable value is backed out of it, matching how the reference
 * product treats "with Tax". Returns null when the price is not a number.
 *
 * Two of the three are rounded and the third is the difference, so the parts
 * always add up to the total. Rounding all three off the same unrounded figures
 * does not: at ₹5.00 and 0.1% tax it gave "5.00 + 0.01 = 5.00", and a breakdown
 * that contradicts its own total is worse than no breakdown.
 *
 * Which one is derived depends on which number the seller typed. On "with Tax"
 * the price is what the buyer pays, so the total is left exactly as entered and
 * the tax is what remains once the taxable value comes out of it. On "without"
 * the price is the taxable value, so the total is the one that moves.
 */
export function deriveAmounts(
  sellingPrice: string,
  taxMode: "with" | "without",
  rate: string
) {
  const price = Number(sellingPrice);
  const pct = Number(rate);
  if (!sellingPrice.trim() || !Number.isFinite(price) || !Number.isFinite(pct)) {
    return null;
  }

  let taxable: number;
  let tax: number;
  let gross: number;
  if (taxMode === "with") {
    gross = toPaise(price);
    taxable = toPaise(gross / (1 + pct / 100));
    tax = toPaise(gross - taxable);
  } else {
    taxable = toPaise(price);
    tax = toPaise(taxable * (pct / 100));
    gross = toPaise(taxable + tax);
  }

  return {
    taxableValue: taxable.toFixed(2),
    tax: tax.toFixed(2),
    invoiceValue: gross.toFixed(2),
    total: gross.toFixed(2),
  };
}
