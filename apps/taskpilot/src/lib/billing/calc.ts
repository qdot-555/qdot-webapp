/**
 * Invoice arithmetic.
 *
 * Everything is done in whole paise (and quantities in thousandths), with the
 * few multiplications that could outgrow a double done in BigInt. Amounts come
 * in and go out as the decimal strings the database stores, so a total is never
 * a float that happens to print right.
 *
 * The server runs this on every save and ignores whatever totals the browser
 * sent; the editor runs the same function so what it shows is what gets saved.
 */

import { currencyMeta, DEFAULT_CURRENCY, normalizeCurrencyCode } from "./currencies";

export interface LineInput {
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  taxRate: string;
  /** Compensation cess, a percent of the taxable value on top of GST. */
  cessRate?: string;
}

export interface LineAmounts {
  /** Quantity × price, before the discount. */
  gross: string;
  discountAmount: string;
  /** This line's share of the extra discount, taken off its taxable value. */
  extraDiscount: string;
  /** After both discounts: what the tax is worked out on. */
  taxableValue: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  total: string;
}

export interface DocumentTotals {
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  /** GST and cess together. */
  taxTotal: string;
  /** Non-GST expenses / fees paid on behalf of the customer. */
  expensesTotal: string;
  roundOff: string;
  extraDiscount: string;
  total: string;
}

/** A charge on top of the items (shipping, packing), before tax. */
export interface ChargeInput {
  name: string;
  amount: string;
  taxRate: string;
}

/** A non-GST expense / fee paid on behalf of the customer, added after tax. */
export interface ExpenseInput {
  name: string;
  amount: string;
}

export interface ChargeAmounts {
  name: string;
  /** As typed: before tax and before its share of the extra discount. */
  amount: string;
  /** After its share of the extra discount: what the tax is worked out on. */
  taxableValue: string;
  taxRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

/**
 * A decimal string as an integer scaled by 10^places, or null when it is not a
 * plain non-negative decimal with at most that many places.
 */
export function parseScaled(value: string, places: number): number | null {
  const trimmed = value.trim();
  const match = /^(\d+)(?:\.(\d*))?$/.exec(trimmed);
  if (!match) return null;
  const [, whole, frac = ""] = match;
  if (frac.length > places) return null;
  const scaled = Number(whole + frac.padEnd(places, "0"));
  return Number.isSafeInteger(scaled) ? scaled : null;
}

/** Paise as the "1234.50" the database stores. Handles negatives, for round-off. */
export function formatPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}${rupees}.${rest}`;
}

/** A stored amount back to paise; anything unreadable counts as zero. */
export function toPaise(value: string | null | undefined): number {
  if (!value) return 0;
  const negative = value.trim().startsWith("-");
  const parsed = parseScaled(negative ? value.trim().slice(1) : value, 2);
  if (parsed === null) return 0;
  return negative ? -parsed : parsed;
}

/** round(a × b ÷ d), half away from zero, exact for any inputs we can store. */
function mulDiv(a: number, b: number, d: number): number {
  const num = BigInt(a) * BigInt(b);
  const den = BigInt(d);
  const negative = num < BigInt(0) !== den < BigInt(0);
  const absNum = num < BigInt(0) ? -num : num;
  const absDen = den < BigInt(0) ? -den : den;
  const q = (absNum * BigInt(2) + absDen) / (absDen * BigInt(2));
  return Number(negative ? -q : q);
}

/**
 * Convert an amount in minor units (paise/cents) of the document's currency
 * into INR paise using the stored exchange rate (1 <CCY> = X INR, up to 6
 * decimal places). Unreadable or non-positive rates fall back to 1:1.
 */
export function scaleToInrPaise(paise: number, exchangeRate: string | null | undefined): number {
  if (!exchangeRate) return paise;
  const rateMicros = parseScaled(exchangeRate, 6);
  if (!rateMicros || rateMicros <= 0 || rateMicros === 1_000_000) return paise;
  return mulDiv(paise, rateMicros, 1_000_000);
}

/** Convert a stored decimal string amount in document currency into an INR decimal string. */
export function convertAmountToInr(value: string | null | undefined, exchangeRate: string | null | undefined): string {
  return formatPaise(scaleToInrPaise(toPaise(value), exchangeRate));
}

interface LinePaise {
  gross: number;
  discount: number;
  /**
   * `gross` and `discount` without tax: the same as them on a line priced
   * without tax. On a tax-inclusive line they are what the bill's summary
   * adds up, so that subtotal less discount is the taxable value.
   */
  grossExTax: number;
  discountExTax: number;
  /** Share of the extra discount. */
  extra: number;
  taxable: number;
  rateBp: number;
  cessBp: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  total: number;
}

/** Tax on a taxable value, the way a line priced without tax works it out. */
function taxOn(taxable: number, rateBp: number, cessBp: number, interstate: boolean) {
  // Each half is worked out on its own, the way a GST invoice prints them:
  // 9% of the taxable value twice, not 18% then split.
  const half = interstate ? 0 : mulDiv(taxable, rateBp, 20000);
  const igst = interstate ? mulDiv(taxable, rateBp, 10000) : 0;
  const cess = mulDiv(taxable, cessBp, 10000);
  return { cgst: half, sgst: half, igst, cess, total: taxable + half + half + igst + cess };
}

function linePaise(line: LineInput, interstate: boolean): LinePaise {
  const qty = parseScaled(line.quantity, 3) ?? 0; // thousandths
  const price = parseScaled(line.unitPrice, 2) ?? 0; // paise
  const discountBp = Math.min(parseScaled(line.discountPercent || "0", 2) ?? 0, 10000);
  const rateBp = parseScaled(line.taxRate || "0", 2) ?? 0; // 18% → 1800
  const cessBp = Math.min(parseScaled(line.cessRate || "0", 2) ?? 0, 30000);

  const gross = mulDiv(qty, price, 1000);
  const discount = mulDiv(gross, discountBp, 10000);
  const net = gross - discount;

  if (!line.priceIncludesTax) {
    return {
      gross,
      discount,
      grossExTax: gross,
      discountExTax: discount,
      extra: 0,
      taxable: net,
      rateBp,
      cessBp,
      ...taxOn(net, rateBp, cessBp, interstate),
    };
  }

  // The price is what the buyer pays; the taxable value is backed out of it
  // and the line must still add up to `net`.
  let taxable = mulDiv(net, 10000, 10000 + rateBp + cessBp);
  let cgst = 0;
  let igst = 0;
  const cess = mulDiv(taxable, cessBp, 10000);
  if (interstate) {
    igst = net - taxable - cess;
  } else {
    // Two equal halves, each worked out the way the exclusive path does, so
    // the invoice never prints CGST 7.64 beside SGST 7.63. When `net` less
    // the two halves is a paisa off the backed-out value, that paisa goes to
    // the taxable value rather than to one half.
    cgst = mulDiv(taxable, rateBp, 20000);
    taxable = net - cgst - cgst - cess;
  }
  // The discount has its tax backed out on its own, so no discount stays 0.00,
  // and the gross takes whatever is left, so the two always add up to `taxable`.
  const discountExTax = mulDiv(discount, 10000, 10000 + rateBp + cessBp);
  return {
    gross,
    discount,
    grossExTax: taxable + discountExTax,
    discountExTax,
    extra: 0,
    taxable,
    rateBp,
    cessBp,
    cgst,
    sgst: cgst,
    igst,
    cess,
    total: net,
  };
}

/**
 * A line with its share of the extra discount taken off the taxable value, and
 * the tax worked out again on what is left. On a tax-inclusive line that is the
 * backed-out value, so the buyer pays less than the price and the tax falls
 * with it.
 */
function lessExtra(p: LinePaise, share: number, interstate: boolean): LinePaise {
  if (share === 0) return p;
  const taxable = p.taxable - share;
  return { ...p, extra: share, taxable, ...taxOn(taxable, p.rateBp, p.cessBp, interstate) };
}

function amountsOf(p: LinePaise): LineAmounts {
  return {
    gross: formatPaise(p.gross),
    discountAmount: formatPaise(p.discount),
    extraDiscount: formatPaise(p.extra),
    taxableValue: formatPaise(p.taxable),
    cgst: formatPaise(p.cgst),
    sgst: formatPaise(p.sgst),
    igst: formatPaise(p.igst),
    cess: formatPaise(p.cess),
    total: formatPaise(p.total),
  };
}

/** One line on its own, before any extra discount on the bill. */
export function computeLine(line: LineInput, interstate: boolean): LineAmounts {
  return amountsOf(linePaise(line, interstate));
}

/**
 * Split `amount` paise across `weights` in proportion, so the parts add up to
 * it exactly: each takes the whole paise of its share, and the paise left over
 * go to the largest remainders (the earlier one on a tie). `amount` must not
 * be more than the weights add up to.
 */
export function allocatePaise(amount: number, weights: number[]): number[] {
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (amount <= 0 || total <= 0) return weights.map(() => 0);
  const big = BigInt(total);
  const parts = weights.map((w) => {
    const n = BigInt(amount) * BigInt(w);
    return { share: Number(n / big), rest: n % big };
  });
  let left = amount - parts.reduce((acc, p) => acc + p.share, 0);
  const order = parts
    .map((_, i) => i)
    .sort((a, b) => (parts[a].rest === parts[b].rest ? a - b : parts[a].rest > parts[b].rest ? -1 : 1));
  for (const i of order) {
    if (left <= 0) break;
    parts[i].share += 1;
    left -= 1;
  }
  return parts.map((p) => p.share);
}

/**
 * The largest amount a numeric(14, 2) column holds, in paise. Anything bigger is
 * refused rather than stored wrong — well past any real invoice, and still far
 * inside the range where a double counts paise exactly.
 */
export const MAX_AMOUNT_PAISE = 99_999_999_999_999;

export function computeDocument(
  lines: LineInput[],
  options: {
    interstate: boolean;
    roundOff: boolean;
    /** Taxed like a line priced without tax, and part of the taxable value. */
    charges?: ChargeInput[];
    /** Non-GST disbursements / fees paid on behalf of the customer, added after tax. */
    expenses?: ExpenseInput[];
    /**
     * An amount off the whole bill. A discount shown on the invoice lowers the
     * taxable value (CGST s.15(3)(a)), so it is spread over the lines and
     * charges by their taxable values, and the tax is worked out on what is left.
     */
    extraDiscount?: string;
    /**
     * The buyer pays the tax to the government (reverse charge): it is still
     * worked out and printed, but nothing of it is owed to the seller.
     */
    reverseCharge?: boolean;
  }
): {
  lines: LineAmounts[];
  charges: ChargeAmounts[];
  expenses: ExpenseInput[];
  totals: DocumentTotals;
  tooLarge: boolean;
  /** The extra discount is more than the taxable value; it was capped at that. */
  discountTooLarge: boolean;
} {
  const { interstate } = options;
  const charges = options.charges ?? [];
  const expensesInput = options.expenses ?? [];
  const expensesPaise = expensesInput.map((e) => parseScaled(e.amount, 2) ?? 0);
  const expensesTotal = expensesPaise.reduce((acc, p) => acc + p, 0);
  const chargeBase = charges.map((c) =>
    linePaise(
      { quantity: "1", unitPrice: c.amount, priceIncludesTax: false, discountPercent: "0", taxRate: c.taxRate },
      interstate
    )
  );
  const base = [...lines.map((l) => linePaise(l, interstate)), ...chargeBase];
  const sum = (pick: (p: LinePaise) => number, from: LinePaise[]) => from.reduce((acc, p) => acc + pick(p), 0);

  const taxableBefore = sum((p) => p.taxable, base);
  const wantedDiscount = parseScaled(options.extraDiscount || "0", 2) ?? 0;
  const extraDiscount = Math.min(wantedDiscount, taxableBefore);
  const shares = allocatePaise(
    extraDiscount,
    base.map((p) => p.taxable)
  );
  const all = base
    .map((p, i) => lessExtra(p, shares[i], interstate))
    .map((p) => (options.reverseCharge ? { ...p, total: p.taxable } : p));
  const parts = all.slice(0, lines.length);

  const cgst = sum((p) => p.cgst, all);
  const sgst = sum((p) => p.sgst, all);
  const igst = sum((p) => p.igst, all);
  const cess = sum((p) => p.cess, all);
  const taxable = sum((p) => p.taxable, all);
  const tax = cgst + sgst + igst + cess;
  const supplyTotal = options.reverseCharge ? taxable : taxable + tax;
  // Non-GST expenses are added after tax so GST applies only to the supply excluding expenses.
  const exact = supplyTotal + expensesTotal;
  // To the nearest rupee, as most Indian invoices are billed.
  const rounded = options.roundOff ? Math.round(exact / 100) * 100 : exact;
  // Without tax, so the summary reads subtotal − discount = taxable value on a
  // bill with tax-inclusive prices too.
  const subtotal = sum((p) => p.grossExTax, parts);
  const discountTotal = sum((p) => p.discountExTax, parts);
  // Every amount that is stored, per line and in total. A 100% discount can
  // leave a tiny total under a subtotal far too big for the column.
  const tooLarge =
    [subtotal, discountTotal, taxableBefore, cgst, sgst, igst, cess, expensesTotal, exact, extraDiscount, rounded].some(
      (v) => Math.abs(v) > MAX_AMOUNT_PAISE
    ) ||
    expensesPaise.some((v) => v > MAX_AMOUNT_PAISE) ||
    base.some((p) => [p.gross, p.discount, p.taxable, p.total].some((v) => v > MAX_AMOUNT_PAISE));

  return {
    tooLarge,
    discountTooLarge: wantedDiscount > taxableBefore,
    lines: parts.map(amountsOf),
    charges: all.slice(lines.length).map((p, i) => ({
      name: charges[i].name,
      amount: formatPaise(chargeBase[i].taxable),
      taxableValue: formatPaise(p.taxable),
      taxRate: charges[i].taxRate,
      cgst: formatPaise(p.cgst),
      sgst: formatPaise(p.sgst),
      igst: formatPaise(p.igst),
      total: formatPaise(p.total),
    })),
    expenses: expensesInput.map((e, i) => ({
      name: e.name,
      amount: formatPaise(expensesPaise[i]),
    })),
    totals: {
      subtotal: formatPaise(subtotal),
      discountTotal: formatPaise(discountTotal),
      taxableTotal: formatPaise(taxable),
      cgstTotal: formatPaise(cgst),
      sgstTotal: formatPaise(sgst),
      igstTotal: formatPaise(igst),
      cessTotal: formatPaise(cess),
      taxTotal: formatPaise(tax),
      expensesTotal: formatPaise(expensesTotal),
      extraDiscount: formatPaise(extraDiscount),
      roundOff: formatPaise(rounded - exact),
      total: formatPaise(rounded),
    },
  };
}

/**
 * Whether an issued document rounds its total: as it did when issued, not as
 * today's setting says. A round-off on record means it was on. With none, a
 * total in paise means it was off; a whole-rupee total cannot tell, so today's
 * setting decides, which leaves that total as it is either way.
 *
 * The server saves with this and the editor shows with it, so the two agree.
 */
export function keptRoundOff(
  doc: { roundOff: string | null; total: string | null },
  today: boolean
): boolean {
  if (toPaise(doc.roundOff) !== 0) return true;
  if (toPaise(doc.total) % 100 !== 0) return false;
  return today;
}

/** Amount in words: Indian Lakh/Crore style for INR, international Million/Billion for other currencies. */
export function amountInWords(amount: string, currency: string = DEFAULT_CURRENCY): string {
  const code = normalizeCurrencyCode(currency);
  const meta = currencyMeta(code);
  const minor = Math.abs(toPaise(amount));
  const major = Math.floor(minor / 100);
  const rest = minor % 100;

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen",
    "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const twoDigits = (n: number) =>
    n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`;
  const threeDigits = (n: number) => {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return [h ? `${ones[h]} Hundred` : "", r ? twoDigits(r) : ""].filter(Boolean).join(" ");
  };

  const indianWords = (n: number): string => {
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest3 = n % 1000;
    return [
      crore ? `${indianWords(crore)} Crore` : "",
      lakh ? `${twoDigits(lakh)} Lakh` : "",
      thousand ? `${twoDigits(thousand)} Thousand` : "",
      rest3 ? threeDigits(rest3) : "",
    ]
      .filter(Boolean)
      .join(" ");
  };

  const intlWords = (n: number): string => {
    if (n === 0) return "Zero";
    const scales = ["", "Thousand", "Million", "Billion", "Trillion"];
    const parts: string[] = [];
    let rem = n;
    let idx = 0;
    while (rem > 0 && idx < scales.length) {
      const chunk = rem % 1000;
      if (chunk > 0) {
        const chunkText = threeDigits(chunk);
        parts.unshift(scales[idx] ? `${chunkText} ${scales[idx]}` : chunkText);
      }
      rem = Math.floor(rem / 1000);
      idx += 1;
    }
    return parts.join(" ");
  };

  const majorWords = code === DEFAULT_CURRENCY ? indianWords(major) : intlWords(major);
  const majorLabel = major === 1 ? meta.majorSingular : meta.majorPlural;
  const minorLabel = rest === 1 ? meta.minorSingular : meta.minorPlural;
  const majorPart = `${majorWords} ${majorLabel}`;
  return rest ? `${majorPart} and ${twoDigits(rest)} ${minorLabel} Only` : `${majorPart} Only`;
}
