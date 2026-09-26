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

export interface LineInput {
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  taxRate: string;
}

export interface LineAmounts {
  /** Quantity × price, before the discount. */
  gross: string;
  discountAmount: string;
  taxableValue: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
}

export interface DocumentTotals {
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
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

export interface ChargeAmounts {
  name: string;
  amount: string;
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

interface LinePaise {
  gross: number;
  discount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

function linePaise(line: LineInput, interstate: boolean): LinePaise {
  const qty = parseScaled(line.quantity, 3) ?? 0; // thousandths
  const price = parseScaled(line.unitPrice, 2) ?? 0; // paise
  const discountBp = Math.min(parseScaled(line.discountPercent || "0", 2) ?? 0, 10000);
  const rateBp = parseScaled(line.taxRate || "0", 2) ?? 0; // 18% → 1800

  const gross = mulDiv(qty, price, 1000);
  const discount = mulDiv(gross, discountBp, 10000);
  const net = gross - discount;

  let taxable: number;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (line.priceIncludesTax) {
    // The price is what the buyer pays; the taxable value is backed out of it
    // and the line must still add up to `net`.
    taxable = mulDiv(net, 10000, 10000 + rateBp);
    if (interstate) {
      igst = net - taxable;
    } else {
      // Two equal halves, each worked out the way the exclusive path does, so
      // the invoice never prints CGST 7.64 beside SGST 7.63. When `net` less
      // the two halves is a paisa off the backed-out value, that paisa goes to
      // the taxable value rather than to one half.
      cgst = mulDiv(taxable, rateBp, 20000);
      sgst = cgst;
      taxable = net - cgst - sgst;
    }
  } else {
    taxable = net;
    if (interstate) {
      igst = mulDiv(taxable, rateBp, 10000);
    } else {
      // Each half is worked out on its own, the way a GST invoice prints them:
      // 9% of the taxable value twice, not 18% then split.
      cgst = mulDiv(taxable, rateBp, 20000);
      sgst = cgst;
    }
  }

  return { gross, discount, taxable, cgst, sgst, igst, total: taxable + cgst + sgst + igst };
}

export function computeLine(line: LineInput, interstate: boolean): LineAmounts {
  const p = linePaise(line, interstate);
  return {
    gross: formatPaise(p.gross),
    discountAmount: formatPaise(p.discount),
    taxableValue: formatPaise(p.taxable),
    cgst: formatPaise(p.cgst),
    sgst: formatPaise(p.sgst),
    igst: formatPaise(p.igst),
    total: formatPaise(p.total),
  };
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
    /** An amount off the whole bill, after tax and before round-off. */
    extraDiscount?: string;
  }
): {
  lines: LineAmounts[];
  charges: ChargeAmounts[];
  totals: DocumentTotals;
  tooLarge: boolean;
  /** The extra discount is more than the bill; it was capped at the bill. */
  discountTooLarge: boolean;
} {
  const charges = options.charges ?? [];
  const chargeParts = charges.map((c) =>
    linePaise(
      { quantity: "1", unitPrice: c.amount, priceIncludesTax: false, discountPercent: "0", taxRate: c.taxRate },
      options.interstate
    )
  );
  const parts = lines.map((l) => linePaise(l, options.interstate));
  const all = [...parts, ...chargeParts];
  const sum = (pick: (p: LinePaise) => number, from = all) => from.reduce((acc, p) => acc + pick(p), 0);

  const cgst = sum((p) => p.cgst);
  const sgst = sum((p) => p.sgst);
  const igst = sum((p) => p.igst);
  const taxable = sum((p) => p.taxable);
  const beforeDiscount = taxable + cgst + sgst + igst;
  const wantedDiscount = parseScaled(options.extraDiscount || "0", 2) ?? 0;
  const extraDiscount = Math.min(wantedDiscount, beforeDiscount);
  const exact = beforeDiscount - extraDiscount;
  // To the nearest rupee, as most Indian invoices are billed.
  const rounded = options.roundOff ? Math.round(exact / 100) * 100 : exact;
  const subtotal = sum((p) => p.gross, parts);
  const discountTotal = sum((p) => p.discount, parts);
  // Every amount that is stored, per line and in total. A 100% discount can
  // leave a tiny total under a subtotal far too big for the column.
  const tooLarge =
    [subtotal, discountTotal, taxable, cgst, sgst, igst, beforeDiscount, extraDiscount, rounded].some(
      (v) => Math.abs(v) > MAX_AMOUNT_PAISE
    ) ||
    all.some((p) => [p.gross, p.discount, p.taxable, p.total].some((v) => v > MAX_AMOUNT_PAISE));

  return {
    tooLarge,
    discountTooLarge: wantedDiscount > beforeDiscount,
    lines: parts.map((_, i) => computeLine(lines[i], options.interstate)),
    charges: chargeParts.map((p, i) => ({
      name: charges[i].name,
      amount: formatPaise(p.taxable),
      taxRate: charges[i].taxRate,
      cgst: formatPaise(p.cgst),
      sgst: formatPaise(p.sgst),
      igst: formatPaise(p.igst),
      total: formatPaise(p.total),
    })),
    totals: {
      subtotal: formatPaise(subtotal),
      discountTotal: formatPaise(discountTotal),
      taxableTotal: formatPaise(taxable),
      cgstTotal: formatPaise(cgst),
      sgstTotal: formatPaise(sgst),
      igstTotal: formatPaise(igst),
      taxTotal: formatPaise(cgst + sgst + igst),
      extraDiscount: formatPaise(extraDiscount),
      roundOff: formatPaise(rounded - exact),
      total: formatPaise(rounded),
    },
  };
}

/** Rupees in words, Indian style: "One Lakh Twenty Thousand Rupees and Fifty Paise Only". */
export function amountInWords(amount: string): string {
  const paise = Math.abs(toPaise(amount));
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;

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

  const words = (n: number): string => {
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest3 = n % 1000;
    return [
      crore ? `${words(crore)} Crore` : "",
      lakh ? `${twoDigits(lakh)} Lakh` : "",
      thousand ? `${twoDigits(thousand)} Thousand` : "",
      rest3 ? threeDigits(rest3) : "",
    ]
      .filter(Boolean)
      .join(" ");
  };

  const rupeePart = `${words(rupees)} Rupees`;
  return rest ? `${rupeePart} and ${twoDigits(rest)} Paise Only` : `${rupeePart} Only`;
}
