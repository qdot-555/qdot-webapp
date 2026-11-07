/**
 * "Create invoice for Ravi Traders, 10 Cement bag at 450, 18% GST" — read as a
 * request for an invoice or a quotation.
 *
 * Pure: a sentence (or a pasted block, one item per line) in, a request out.
 * Nothing is looked up here. `invoice-action.ts` matches the customer and the
 * items against the workspace, fills in what the catalogue knows, and shows the
 * whole bill for confirmation before anything is saved.
 *
 * What is read is only what was written. A price, a quantity or a tax rate
 * nobody gave is left out, so the plan can take it from the catalogue or say
 * plainly that it is missing.
 */

export type BillDocType = "invoice" | "quotation";

export interface InvoiceLineRequest {
  /** What the line is, as written. Matched against the catalogue later. */
  name: string;
  quantity?: string;
  /** Rupees, as written. */
  price?: string;
  /** True when the line said its price already has GST in it. */
  priceIncludesTax?: boolean;
  taxRate?: string;
  discountPercent?: string;
  /** "discount 50" in rupees. Bills hold percentages, so the plan asks about it. */
  discountAmount?: string;
  unit?: string;
  hsn?: string;
  /**
   * A number with nothing to say what it is: "Cement bag 10". The plan decides
   * between quantity and price once it knows whether the catalogue has a price.
   */
  loose?: string;
  /**
   * The price was read from where it stood ("Cement 10 450"), not from "at", "@",
   * "₹" or "x". Only such a price may turn out to be part of an item's name.
   */
  priceGuessed?: boolean;
}

export interface CreateInvoiceRequest {
  kind: "create-invoice";
  docType: BillDocType;
  /** Who it is for, as written: a name, a company, a phone or a GSTIN. */
  customer: string;
  /** Details for a customer who is not on the list yet. */
  customerPhone?: string;
  customerEmail?: string;
  customerGstin?: string;
  /** The name was read with no "for" before it, so the plan checks it is not an item. */
  customerBare?: boolean;
  lines: InvoiceLineRequest[];
  /** "18% GST" said once for the whole bill. A line's own rate wins. */
  defaultTaxRate?: string;
  /** "all prices include GST", said once for the whole bill. */
  pricesIncludeTax?: boolean;
  /** "5% discount" said on its own, for the whole bill. A line's own discount wins. */
  defaultDiscountPercent?: string;
  /** "discount 200" said on its own, in rupees. Asked about, as for a line. */
  discountAmount?: string;
  /** Days until due (invoice) or valid till (quotation). */
  dueDays?: number;
  reference?: string;
}

/** Asking how, not asking for one: "how do I create an invoice?" */
const ASKING =
  /^(how|where|why|what|which|who|when|is there|are there|does|do i|did i|can i|could i|should i|may i)\b/i;

const POLITE =
  /^(please|pls|plz|can you|could you|would you|will you|kindly|i want to|i need to|i want|i need|i would like to|i'd like to|let's|lets|help me)\s+/i;

const VERB = /^(create|make|raise|generate|prepare|draft|new|add|issue|write|send)\s+/i;

const FILLER = /^(a|an|the|one|new|fresh|gst|tax|draft)\s+/i;

/** The document asked for, and the words that name it. */
const DOC_NOUN =
  /^(tax\s+invoice|invoice|bill|quotation|quote|estimate|proforma(?:\s+invoice)?)\b[\s:,-]*/i;

const GSTIN = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i;
const EMAIL = /[^\s<>()[\]{},;:"']+@[^\s<>()[\]{},;:"']+\.[a-z]{2,}/i;
/** An Indian mobile number, with or without +91. */
const PHONE = /(?:\+?91[\s-]?)?\b[6-9][0-9]{9}\b/;

/** Words that mark a detail of the bill rather than an item. */
const DUE_DAYS =
  /\b(?:due|valid(?:\s+for|\s+till)?|payable|payment\s+(?:in|within|after)|credit(?:\s+(?:of|period))?)\s+(?:in\s+|within\s+)?(\d{1,3})\s*days?\b|\b(\d{1,3})\s*days?\s+credit\b(?:\s+period)?/i;
/** The days a DUE_DAYS match gives. */
const dueDaysOf = (m: RegExpExecArray) => Number(m[1] ?? m[2]);
/**
 * "net 30" ending a piece. Only a term when it is the whole piece or comes
 * after a price: "mosquito net 2 at 350" is an item.
 */
const NET_TERMS = /(^|\s)net\s*(\d{1,3})\s*(?:days?)?\s*$/i;
const REFERENCE =
  /\b(?:ref(?:erence)?|po|p\.o\.|purchase\s+order)(?:\s*(?:no\.?|number|#))?[\s:#-]+([A-Za-z0-9][A-Za-z0-9/-]{0,40})/i;
const INCLUSIVE = /\b(?:incl(?:usive)?\.?|including|with)\s*(?:of\s+)?(?:gst|tax)\b|\b(?:gst|tax)\s+(?:inclusive|included|incl\.?)\b|\binclusive\b/i;
// "+" has no word boundary before it, so it sits outside the \b group.
const EXCLUSIVE = /(?:\b(?:excl(?:usive)?\.?|excluding|plus)|\+)\s*(?:of\s+)?(?:gst|tax)\b|\b(?:gst|tax)\s+extra\b/i;
/**
 * A rate said together with which way it goes: "incl. 18% GST", "+ 5% GST".
 * Read before TAX, which would otherwise take the rate and leave "incl" behind
 * as part of the item's name. "With 18% GST" says nothing about which way.
 */
const RATE_INCLUSIVE =
  /\b(?:incl(?:usive)?\.?|including|inclusive\s+of)\s*(?:of\s+)?(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:gst|tax|igst)\b/i;
const RATE_EXCLUSIVE =
  /(?:\b(?:excl(?:usive)?\.?|excluding|plus)|\+)\s*(?:of\s+)?(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:gst|tax|igst)\b/i;
/**
 * "tax 18% included", "18% gst extra": the rate first, then which way. Read
 * before TAX, which would take the rate and leave "included" in the name.
 */
const RATE_THEN_WAY =
  /\b(?:(?:gst|tax|igst)\s*(?:@|at|of|:)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*%?|(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:gst|tax|igst))\s*(?:(inclusive|included|incl\.?)|extra|exclusive|excluded|excl\.?)(?![a-z])/i;
/** A discount as a percent. Without the %, "discount 50" is more likely ₹50 than half off. */
const DISCOUNT =
  /\b(\d{1,3}(?:\.\d{1,2})?)\s*%\s*(?:off|discount|disc\.?)|\b(?:discount|disc\.?|less)\s*(?:of\s*)?@?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%/i;
/**
 * A discount in rupees: "discount 50", "less ₹200", "₹100 off". A bill only
 * holds percentages, so this is kept to be asked about, never guessed.
 */
const DISCOUNT_AMOUNT =
  /\b(?:discount|less)\s*(?:of\s*)?(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d{1,2})?)\b(?!\s*%)|(?:₹|\brs\.?|\binr)\s*(\d+(?:\.\d{1,2})?)\s*(?:off|discount)\b|\b(\d+(?:\.\d{1,2})?)\s*(?:rs|rupees)\s*(?:off|discount)\b/i;
const TAX =
  /\b(?:gst|tax|igst)\s*(?:@|at|of|:)?\s*(\d{1,2}(?:\.\d{1,2})?)\s*%?|(\d{1,2}(?:\.\d{1,2})?)\s*%\s*(?:gst|tax|igst)?/i;
const HSN = /\b(?:hsn|sac)(?:\s*code)?\s*[:#-]?\s*([0-9]{4,8})\b/i;

/** Units people count things in. The unit is kept when it is said. */
const UNITS =
  "nos?|numbers?|pcs?|pieces?|units?|qty|kgs?|kilos?|grams?|gms?|g|tons?|tonnes?|bags?|boxes?|box|packets?|pkts?|cartons?|bottles?|litres?|liters?|ltrs?|l|metres?|meters?|mtrs?|m|ft|feet|sq\\.?\\s*ft|sqft|hours?|hrs?|minutes?|mins?|days?|weeks?|wks?|months?|years?|yrs?|sets?|pairs?|dozens?|rolls?|sheets?|bundles?";

/** "₹450", "Rs. 450", "@ 450", "at 450", "rate 450", "450/-", "450 each". */
const PRICE = [
  /(?:(?:@|\bat\b|\brate\b|\bprice\b|\bfor\b)\s*:?\s*)?(?:₹|\brs\.?|\binr)\s*(\d+(?:\.\d{1,2})?)(?:\s*\/-)?(?:\s*(?:each|per\s+[a-z]+|\/\s*[a-z]+))?/i,
  // "for 3 months" is a quantity, not a price of 3.
  new RegExp(
    `(?:@|\\bat\\b|\\brate\\b|\\bprice\\b|\\bpriced\\s+at\\b|\\bcosts?\\b|\\bfor\\b(?!\\s*\\d+(?:\\.\\d+)?\\s*(?:${UNITS})\\b))\\s*:?\\s*(\\d+(?:\\.\\d{1,2})?)(?:\\s*\\/-)?(?:\\s*(?:each|per\\s+[a-z]+|\\/\\s*[a-z]+))?`,
    "i"
  ),
  /\b(\d+(?:\.\d{1,2})?)\s*\/-/,
  /\b(\d+(?:\.\d{1,2})?)\s*(?:each|per\s+[a-z]+|\/\s*(?:pc|piece|unit|kg|bag|box|hour|hr|day|month|nos?))\b/i,
  // "450 rupees", "450 rs": the money word after the number.
  /\b(\d+(?:\.\d{1,2})?)\s*(?:rupees|rs|inr)\b\.?(?!\s*(?:off|discount)\b)/i,
] as const;

/** "10 x Cement", "x 10", "qty 10", "10 nos", "10 bags". */
// One letter glued to the number is part of the name ("5k bricks", "4k monitor");
// a word glued to it is not ("10cement").
// "100 xerox copies", "5 xl shirts": an x starting a word is not the times sign.
const QTY_LEADING = new RegExp(`^(\\d+(?:\\.\\d{1,3})?)(?:\\s*(x(?![a-z])|×|\\*)\\s*|\\s*(${UNITS})\\b\\s*(?:of\\s+)?|\\s+|(?=\\(|[a-z]{2}))(?=[a-z(])`, "i");
const QTY_MARKED = /(?:\b(?:x|qty|quantity)|×|\*)\s*:?\s*(\d+(?:\.\d{1,3})?)\b/i;
const QTY_UNIT = new RegExp(`\\b(\\d+(?:\\.\\d{1,3})?)\\s*(${UNITS})\\b`, "i");
/** "10 x 450", "10*450": a quantity times a rate, as written on a bill. */
const QTY_TIMES_PRICE = /(?:^|\s)(\d+(?:\.\d{1,3})?)\s*(?:x|×|\*)\s*(\d+(?:\.\d{1,2})?)(?=\s*(?:each|only|\/-)?\s*$)/i;
/** "10 x 450 cement": the same, before the name. */
const QTY_TIMES_PRICE_FIRST = /^\s*(\d+(?:\.\d{1,3})?)\s*(?:x|×|\*)\s*(\d+(?:\.\d{1,2})?)\s+(?=[a-z])/i;
/** "at 50k", "₹1.5 lakh": "k" written on the number; lakh and thousand as words. */
const SCALED_PRICE =
  /((?:@|\bat\b|\brate\b|\bprice\b|\bfor\b|₹|\brs\.?|\binr\b)\s*:?\s*)(\d+(?:\.\d+)?)(k\b|\s*(?:thousand|lakhs?|lacs?)\b)/gi;
/**
 * "laptop 50k", "website design 1.5 lakh", "45k each": a scaled number ending
 * the piece is a price even with no marker. "22k gold ring" and "4k monitor"
 * have words after it, so they keep their names.
 */
const SCALED_END =
  /(\s)(\d+(?:\.\d+)?)(k|\s*(?:thousand|lakhs?|lacs?))(?=\s*(?:each|only|\/-|rs\.?|rupees|per\s+[a-z]+)?\s*$)/i;
/** Gold purity, not a price: "gold chain 22k". */
const KARATS = new Set(["9", "14", "18", "20", "22", "24"]);
const JEWELLERY = /\b(?:gold|jewel\w*|rings?|chains?|bangles?|necklaces?|earrings?|bracelets?|pendants?|karat|carat|kt)\b/i;
/** The number a "k", "thousand" or "lakh" stands for. */
const scaled = (n: string, scale: string) =>
  String(Math.round(Number(n) * (/^\s*(?:k|th)/i.test(scale) ? 1_000 : 100_000) * 100) / 100);
/** "@ 450 18": a number after a marked price, at the end of the line. */
const RATE_AFTER_PRICE = /(?:@|\bat\b|₹|\brs\.?|\brate\b|\bprice\b)\s*:?\s*\d+(?:\.\d{1,2})?(?:\s*\/-)?\s+(\d{1,2}(?:\.\d{1,2})?)(\s*)$/i;
/** GST rates a bare trailing number can be read as. */
const GST_RATES = new Set(["0.25", "3", "5", "12", "18", "28", "40"]);
/** Two numbers ending a line, as a pasted table has them: "Cement\t10\t450". */
const QTY_THEN_PRICE = /\s(\d+(?:\.\d{1,3})?)\s+(\d+(?:\.\d{1,2})?)\s*$/;
/** "Cement 10 450 18": a pasted row of quantity, price and GST rate. */
const QTY_PRICE_RATE = /\s(\d+(?:\.\d{1,3})?)\s+(\d+(?:\.\d{1,2})?)\s+(\d{1,2}(?:\.\d{1,2})?)\s*$/;
/** "cgst 6% sgst 6%", "CGST @ 9% + SGST @ 9%": GST said in two halves. */
const SPLIT_GST =
  /\b(?:c|s|ut)\s*gst\s*(?:@|at|:)?\s*(\d{1,2}(?:\.\d{1,3})?)\s*%?\s*(?:\+|&|and|,)?\s*(?:c|s|ut)\s*gst\s*(?:@|at|:)?\s*(\d{1,2}(?:\.\d{1,3})?)\s*%?/gi;
/**
 * "18 gst" without the %: a rate, when it is one and only tax words follow.
 * "5 GST filings at 2000" is 5 of a service.
 */
const RATE_BEFORE_GST =
  /\b(\d{1,2}(?:\.\d{1,2})?)\s+(?=(?:gst|igst)\b(?!\s+(?!(?:extra|incl\w*|excl\w*|applicable|on|rate|only|and|plus)\b)[a-z]))/gi;

/** Unit words as the catalogue spells them. */
function unitWord(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const u = raw.toLowerCase().replace(/\s+/g, "");
  const map: Record<string, string> = {
    no: "nos", nos: "nos", number: "nos", numbers: "nos", pc: "pcs", pcs: "pcs", piece: "pcs", pieces: "pcs",
    unit: "nos", units: "nos", qty: "nos", kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", g: "g", gm: "g", gms: "g",
    gram: "g", grams: "g", ton: "ton", tons: "ton", tonne: "ton", tonnes: "ton", bag: "bag", bags: "bag", box: "box",
    boxes: "box", packet: "pkt", packets: "pkt", pkt: "pkt", pkts: "pkt", carton: "ctn", cartons: "ctn",
    bottle: "btl", bottles: "btl", litre: "ltr", litres: "ltr", liter: "ltr", liters: "ltr", ltr: "ltr", ltrs: "ltr",
    l: "ltr", metre: "m", metres: "m", meter: "m", meters: "m", mtr: "m", mtrs: "m", m: "m", ft: "ft", feet: "ft",
    "sq.ft": "sqft", sqft: "sqft", hour: "hr", hours: "hr", hr: "hr", hrs: "hr", minute: "min", minutes: "min", min: "min", mins: "min", day: "day", days: "day",
    week: "week", weeks: "week", wk: "week", wks: "week",
    month: "month", months: "month", year: "year", years: "year", yr: "year", yrs: "year", set: "set", sets: "set", pair: "pair", pairs: "pair", dozen: "dozen",
    dozens: "dozen", roll: "roll", rolls: "roll", sheet: "sheet", sheets: "sheet", bundle: "bundle", bundles: "bundle",
  };
  return map[u] ?? map[u.replace(/\.$/, "")];
}

function tidy(value: string): string {
  return value
    .replace(/^[\s"'“”‘’\-–—•*:,.]+|[\s"'“”‘’\-–—•*:,;.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cut(text: string, match: RegExpExecArray): string {
  return `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
}

/** Strips a leading pattern, repeatedly, so "please can you" is handled. */
function strip(text: string, pattern: RegExp): string {
  let out = text;
  for (let i = 0; i < 4; i++) {
    const next = out.replace(pattern, "");
    if (next === out) break;
    out = next;
  }
  return out;
}

/** A plain number as text, without trailing zeros a person would not write. */
function num(value: string): string {
  return String(Number(value));
}

/**
 * One item out of one piece of text: "10 x Cement bag @ 450 18%".
 *
 * Every detail that matches is cut out, and what is left is the item's name, in
 * the same way the catalogue's own sentence reader works. Returns null when no
 * name is left, or when the piece only held details for the whole bill.
 */
export function parseLine(raw: string): InvoiceLineRequest | null {
  // "at 50k", "₹1.5 lakh": a price in words, read as the number. Only after a
  // price marker, so "22k gold ring" and "4k monitor" keep their names.
  let rest = ` ${raw} `.replace(SCALED_PRICE, (_, mark: string, n: string, scale: string) => `${mark}${scaled(n, scale)}`);
  const line: InvoiceLineRequest = { name: "" };

  // "10 cement @ 450 18": with the count already said, a GST rate straight after
  // the price. Without one, "cement @ 450 5" is 5 of them. A number left at the
  // end otherwise stays in the name ("2 iPhone 15 at 70000").
  const rateAfter = RATE_AFTER_PRICE.exec(rest);
  const before = rateAfter ? rest.slice(0, rateAfter.index) : "";
  const countSaid = QTY_LEADING.test(before.trimStart()) || QTY_MARKED.test(before) || QTY_UNIT.test(before);
  if (rateAfter && countSaid && GST_RATES.has(num(rateAfter[1]))) {
    line.taxRate = num(rateAfter[1]);
    rest = rest.slice(0, rateAfter.index + rateAfter[0].length - rateAfter[1].length - rateAfter[2].length) + " ";
  }

  const hsn = HSN.exec(rest);
  if (hsn) {
    line.hsn = hsn[1];
    rest = cut(rest, hsn);
  }
  const discount = DISCOUNT.exec(rest);
  if (discount) {
    line.discountPercent = num(discount[1] ?? discount[2]);
    rest = cut(rest, discount);
  } else {
    const amount = DISCOUNT_AMOUNT.exec(rest);
    if (amount) {
      line.discountAmount = num(amount[1] ?? amount[2] ?? amount[3]);
      rest = cut(rest, amount);
    }
  }
  const rateWay = RATE_THEN_WAY.exec(rest);
  if (rateWay) {
    line.taxRate = num(rateWay[1] ?? rateWay[2]);
    line.priceIncludesTax = !!rateWay[3];
    rest = cut(rest, rateWay);
  }
  for (const [pattern, includes] of line.taxRate ? [] : ([[RATE_INCLUSIVE, true], [RATE_EXCLUSIVE, false]] as const)) {
    const said = pattern.exec(rest);
    if (said) {
      line.taxRate = num(said[1]);
      line.priceIncludesTax = includes;
      rest = cut(rest, said);
      break;
    }
  }
  const tax = line.taxRate ? null : TAX.exec(rest);
  if (tax) {
    line.taxRate = num(tax[1] ?? tax[2]);
    rest = cut(rest, tax);
  }
  const inclusive = INCLUSIVE.exec(rest);
  if (inclusive) {
    line.priceIncludesTax = true;
    rest = cut(rest, inclusive);
  }
  const exclusive = EXCLUSIVE.exec(rest);
  if (exclusive) {
    line.priceIncludesTax = false;
    rest = cut(rest, exclusive);
  }
  // "laptop 50k", "rent 25k per month", "1.5 lakh + 18% GST": with the tax cut
  // out, a scaled number ending the line is the price. After "2 x" it stays a
  // bare number for the count-times-rate reading; "gold chain 22k" is purity.
  rest = rest.replace(SCALED_END, (match: string, space: string, n: string, scale: string, at: number, whole: string) => {
    if (/^k$/i.test(scale) && KARATS.has(n) && JEWELLERY.test(whole)) return match;
    const times = /(?:(?<![a-z])x|×|\*)\s*$/i.test(whole.slice(0, at));
    return `${space}${times ? "" : "₹"}${scaled(n, scale)}`;
  });
  // "10 x 450" and "450 x 10" are both written; the smaller is the count. The
  // total is the same either way, and the plan checks it against the catalogue.
  const times = QTY_TIMES_PRICE.exec(rest) ?? QTY_TIMES_PRICE_FIRST.exec(rest);
  if (times) {
    const [a, b] = [times[1], times[2]];
    const aIsCount = Number(a) <= Number(b);
    line.quantity = aIsCount ? a : b;
    line.price = aIsCount ? b : a;
    rest = cut(rest, times);
  }
  for (const pattern of line.price ? [] : PRICE) {
    const price = pattern.exec(rest);
    if (price) {
      line.price = price[1];
      rest = cut(rest, price);
      break;
    }
  }

  rest = rest.trim();
  // A quantity read with its price ("10 x 450") needs no other.
  const leading = line.quantity ? null : QTY_LEADING.exec(rest);
  const marked = line.quantity || leading ? null : QTY_MARKED.exec(rest);
  const counted = line.quantity || leading || marked ? null : QTY_UNIT.exec(rest);
  if (leading) {
    line.quantity = leading[1];
    const unit = unitWord(leading[3]);
    if (unit) line.unit = unit;
    rest = rest.slice(leading[0].length);
  } else if (marked) {
    line.quantity = marked[1];
    rest = cut(rest, marked);
  } else if (counted) {
    line.quantity = counted[1];
    const unit = unitWord(counted[2]);
    if (unit) line.unit = unit;
    rest = cut(rest, counted);
  }

  // Three numbers at the end, the last a GST rate: a pasted row of quantity,
  // price and rate, the order of a table's columns.
  const row = line.quantity || line.price || line.taxRate ? null : QTY_PRICE_RATE.exec(` ${rest}`);
  if (row && GST_RATES.has(num(row[3]))) {
    line.quantity = row[1];
    line.price = row[2];
    line.priceGuessed = true;
    line.taxRate = num(row[3]);
    rest = ` ${rest}`.slice(0, row.index);
  }
  // Two numbers at the end, with nothing to say what they are, read as a
  // quantity then a price: the order of a pasted table's columns.
  const pair = line.quantity || line.price ? null : QTY_THEN_PRICE.exec(` ${rest}`);
  if (pair) {
    line.quantity = pair[1];
    line.price = pair[2];
    line.priceGuessed = true;
    rest = ` ${rest}`.slice(0, pair.index);
  }
  // With the count already given, "cement 450 18" is a price then a GST rate.
  const priceRate = line.quantity && !line.price && !line.taxRate ? QTY_THEN_PRICE.exec(` ${rest}`) : null;
  if (priceRate && GST_RATES.has(num(priceRate[2]))) {
    line.price = priceRate[1];
    line.priceGuessed = true;
    line.taxRate = num(priceRate[2]);
    rest = ` ${rest}`.slice(0, priceRate.index);
  }

  // Whatever number is still standing at either end has nothing to say what it
  // is. One between words is part of the name: "Cement OPC 53 grade".
  const loose = /^\s*(\d+(?:\.\d{1,3})?)(?=\s|$)|\s(\d+(?:\.\d{1,3})?)\s*$/.exec(rest);
  // With both already read, it stays in the name: "2 iPhone 15 at 70000".
  if (loose && !(line.quantity && line.price)) {
    const value = loose[1] ?? loose[2];
    rest = cut(rest, loose);
    if (!line.quantity && line.price) line.quantity = value;
    else if (line.quantity && !line.price) {
      line.price = value;
      line.priceGuessed = true;
    } else line.loose = value;
  }

  const name = tidy(
    rest
      .replace(/^\s*(?:of|for|item|product|service)\s+/i, " ")
      // Also when that is all there is: "50 thousand only" leaves no item.
      .replace(/(?:(?:^|\s+)(?:each|only|rs|rupees|per|for|with|and|plus))+\s*$/i, " ")
  );
  if (!name || !/[a-z]/i.test(name)) return null;
  line.name = name;
  return line;
}

/**
 * "Due in 15 days", "10 days credit", "PO 4521": terms of the whole bill, taken
 * out wherever they are said, even beside an item ("10 cement at 450 due in 15
 * days"). A reference beside an item needs a digit, so a word is not taken.
 */
function billTerms(piece: string, request: CreateInvoiceRequest): string {
  let text = piece;
  const due = DUE_DAYS.exec(text);
  if (due) {
    request.dueDays = dueDaysOf(due);
    text = cut(text, due);
  }
  const net = NET_TERMS.exec(text);
  if (net) {
    const before = text.slice(0, net.index);
    // "payment net 15", "terms net 30", or after a price, even a bare one ("cement 450 net 30").
    const termsWord = /(?:^|\s)(?:payment(?:\s+terms?)?|terms?)\s*:?\s*$/i;
    if (!tidy(before) || PRICE_SIGNAL.test(before) || termsWord.test(before) || /[a-z].*\d\s*(?:\/-)?\s*$/i.test(before)) {
      request.dueDays = Number(net[2]);
      text = before.replace(termsWord, " ");
    }
  }
  const ref = REFERENCE.exec(text);
  if (ref && /\d/.test(ref[1]) && tidy(cut(text, ref))) {
    request.reference = ref[1];
    text = cut(text, ref);
  }
  return text.trim();
}

/** A piece of text that only sets something for the whole bill. */
function billWide(piece: string, request: CreateInvoiceRequest): boolean {
  const text = piece.trim();
  if (!text) return true;
  // "18% GST", "GST 18% on all", "all prices include GST".
  const ref = REFERENCE.exec(text);
  if (ref && tidy(cut(text, ref)).split(" ").length <= 1) {
    request.reference = ref[1];
    return true;
  }
  // "5% discount" on its own: for the whole bill, as a line's own would be cut
  // from the line and leave nothing to name an item.
  const wholeBill = (match: RegExpExecArray) =>
    tidy(cut(text, match).replace(/\b(?:on|for|to|all|every|each|the|whole|bill|total|items?|lines?)\b/gi, " ")) === "";
  const discount = DISCOUNT.exec(text);
  if (discount && wholeBill(discount)) {
    request.defaultDiscountPercent = num(discount[1] ?? discount[2]);
    return true;
  }
  const amount = discount ? null : DISCOUNT_AMOUNT.exec(text);
  if (amount && wholeBill(amount)) {
    request.discountAmount = num(amount[1] ?? amount[2] ?? amount[3]);
    return true;
  }
  // "incl GST", "gst included", "+ GST" with no rate: which way the prices go.
  for (const [pattern, includes] of [[INCLUSIVE, true], [EXCLUSIVE, false]] as const) {
    const way = pattern.exec(text);
    if (way && wholeBill(way)) {
      request.pricesIncludeTax = includes;
      return true;
    }
  }
  let rest = text;
  let said = false;
  const tax = TAX.exec(rest);
  if (tax) {
    rest = cut(rest, tax);
    const leftover = tidy(rest.replace(/\b(?:on|for|to|all|every|each|the|items?|lines?|products?)\b/gi, " "));
    if (
      leftover === "" ||
      /^(?:applicable|extra|included|inclusive|exclusive|incl\.?|including|inclusive of|excl\.?|excluding|plus|\+)$/i.test(leftover)
    ) {
      request.defaultTaxRate = num(tax[1] ?? tax[2]);
      if (/^incl|included|including/i.test(leftover)) request.pricesIncludeTax = true;
      if (/extra|^excl|excluding|plus|\+/i.test(leftover)) request.pricesIncludeTax = false;
      said = true;
      rest = "";
    }
  }
  if (!said && /^(?:all\s+)?(?:prices?|rates?)\s+(?:are\s+)?(?:incl(?:usive)?|including|include|with)\b.*(?:gst|tax)/i.test(rest.trim())) {
    request.pricesIncludeTax = true;
    return true;
  }
  if (!said && /^(?:all\s+)?(?:prices?|rates?)\s+(?:are\s+)?(?:excl(?:usive)?|excluding|plus|without)\b.*(?:gst|tax)/i.test(rest.trim())) {
    request.pricesIncludeTax = false;
    return true;
  }
  return said;
}

/**
 * Pulls the customer's name from the start of the text, and what remains.
 *
 * The name runs up to the first break: a colon, a comma, a new line, " with ",
 * or a number that starts the first item ("Ravi Traders 10 bags cement").
 *
 * A number only ends the name when what follows reads as an item — a unit, a
 * price, a rate — or when there is no other break to end it. So "Shop 24
 * Stores, 10 Cement at 450" keeps "Shop 24 Stores" whole.
 */
function splitCustomer(text: string): { customer: string; rest: string } {
  const lead = CUSTOMER_LEAD.exec(text);
  if (!lead) return { customer: "", rest: text };
  const after = text.slice(lead[0].length);
  // "Bill for 10 cement at 450": an item where the name would be, so no customer.
  // A price is needed, not just a count and a unit: "3M India", "7 Days Mart"
  // and "1 Ton Logistics" are names.
  const firstPiece = after.split(HARD_BREAK)[0];
  if (/^\d/.test(after) && PRICE_SIGNAL.test(firstPiece)) return { customer: "", rest: after };
  // "for 3 months rent": a count, a unit, then a word in lower case. A name is
  // written in capitals: "1 Ton Logistics", "7 Days Mart".
  const counted = /^\d+(?:\.\d+)?\s*(\S+)\s+(?:of\s+)?[a-z]/.exec(firstPiece);
  if (counted && unitWord(counted[1])) return { customer: "", rest: after };
  const hard = HARD_BREAK.exec(after);
  const head = hard ? after.slice(0, hard.index) : after;
  const starts = [...head.matchAll(NUMBER_START)].map((m) => m.index ?? 0);
  for (let i = 0; i < starts.length; i++) {
    const segment = head.slice(starts[i], starts[i + 1] ?? head.length);
    const last = i === starts.length - 1;
    // "Ravi Traders 10 cement": a capitalised name, then a count of something in
    // lower case. "Shop 24 Stores" keeps its capitals and stays whole.
    // Only on a bill with no price: with one, the items carry it ("Shop 24
    // stores, 10 cement at 450"), and the name runs up to the comma.
    // A business word before the number ends the name either way: "Ravi Traders
    // 10 cement, 5 sand at 300".
    const countedItem =
      (!PRICE_SIGNAL.test(after) || BUSINESS_END.test(head.slice(0, starts[i]))) &&
      /^[A-Z]/.test(head) &&
      /^\s*\d+(?:\.\d+)?\s+[a-z]/.test(segment);
    if (ITEM_SIGNAL.test(segment) || countedItem || (last && !hard)) {
      return { customer: tidy(head.slice(0, starts[i])), rest: after.slice(starts[i]) };
    }
  }
  if (!hard) return { customer: tidy(after), rest: "" };
  return { customer: tidy(head), rest: after.slice(hard.index) };
}

const CUSTOMER_LEAD = /^(?:for|to|of|customer|client|party|buyer)\s*[:-]?\s+/i;

/**
 * "Bill Ravi Traders 10 cement at 450", "invoice ravi traders for 10 cement":
 * a name straight after the noun, with no "for". Only taken when it is
 * capitalised or ends at "for <number>", so "bill cement 10 at 450" stays an item.
 */
function bareCustomer(text: string, listed: boolean): string {
  if (!/^[a-z]/i.test(text) || CUSTOMER_LEAD.test(text) || OWN_THING.test(text)) return text;
  // With no price, only a capitalised name before a count of something: "Ravi
  // Traders 10 cement, 5 sand", or "Ravi Traders 10 bags cement" when not a
  // list after "Quote:". "Cement 50 bags" ends at its unit, so it is an item.
  // The plan checks the name against the customers and the catalogue.
  if (!PRICE_SIGNAL.test(text) && !SCALED_SIGNAL.test(text)) {
    const named =
      COUNTED_AFTER_NAME.test(text) ||
      NAME_LINE.test(text) ||
      UNIT_AFTER_BUSINESS.test(text) ||
      (!listed && UNIT_AFTER_NAME.test(text));
    return named ? `for ${text}` : text;
  }
  return /^[A-Z]/.test(text) || /^[a-z][^\d,:;\n]*\sfor\s+\d/i.test(text) ? `for ${text}` : text;
}

/** A capitalised name, then a count of something that is not a unit: "Ravi Traders 10 cement". */
const COUNTED_AFTER_NAME = new RegExp(`^[A-Z][^\\d,:;\\n]*\\s\\d+(?:\\.\\d+)?\\s+(?!(?:${UNITS})\\b)[a-z]`);
/** Units of goods, not of time: "3 days work" after a name is an estimate. */
const GOODS_UNITS = UNITS.split("|")
  .filter((u) => !/^(?:hours|hrs|minutes|mins|days|weeks|wks|months|years|yrs)\?$/.test(u))
  .join("|");
/**
 * "Ramesh 5 kg sugar", "Ravi Traders 10 bags cement": a name with every word
 * capitalised, a count of goods, then the item. "Cement 50 bags today" and
 * "Milk 2 litres daily" end in a word that is not an item.
 */
const UNIT_AFTER_NAME = new RegExp(
  `^[A-Z][\\w.&'/-]*(?:[ \\t]+(?:&[ \\t]+)?[A-Z][\\w.&'/-]*)*[ \\t]+\\d+(?:\\.\\d+)?[ \\t]+(?:${GOODS_UNITS})[ \\t]+(?:of[ \\t]+)?(?!(?:only|each|approx\\w*|today|daily|extra|more|total|per|delivered|required|needed|urgent|for|to|at)\\b)[a-z]`
);
/**
 * A price said with "k" or "lakh", with nothing but "only", "each" or tax
 * after it: "Ravi Traders 50k only". "Samsung 4k TV" is a name.
 */
const SCALED_SIGNAL =
  /\d(?:k|\s*(?:thousand|lakhs?|lacs?))\b(?!\s*(?!(?:each|only|per|rs|rupees|plus|incl\w*|excl\w*|gst)\b)[a-z0-9])/i;
/** Words a business name ends with: "Ravi Traders", "Balaji Hardwares", "Sharma & Sons". */
const BUSINESS_WORDS =
  "Traders|Trading|Enterprises?|Stores?|Agenc(?:y|ies)|Industries|Associates|Constructions?|Builders|Mart|Pvt\\.?|Private|Ltd\\.?|Limited|LLP|Co\\.?|Company|Corporation|Sons|Brothers|Bros\\.?|Solutions|Services|Exports|Imports|Textiles|Hardwares?|Electricals?|Electronics|Distributors|Suppliers|Motors|Hotels?|Restaurants?|Hospital|Clinic|Pharma|Medicals?|Foods?|Bakery|Jewellers";
/** A name ending in one, after another word: "Ravi Traders", not "Hotel" alone in "Hotel 7 seas". */
const BUSINESS_END = new RegExp(`\\S\\s+(?:&\\s+)?(?:${BUSINESS_WORDS})\\s*$`, "i");
/**
 * "Ravi Traders 10 bags cement", "Ravi traders 10 kg rice": a business name,
 * then a count of goods, even in a list after "Quote:".
 */
const UNIT_AFTER_BUSINESS = new RegExp(
  `^[A-Z][^\\d,:;\\n]*?\\S[ \\t]+(?:&[ \\t]+)?(?:${BUSINESS_WORDS})[ \\t]+\\d+(?:\\.\\d+)?[ \\t]+(?:${GOODS_UNITS})[ \\t]+(?:of[ \\t]+)?[a-z]`,
  "i"
);
/** A name on its own line, then the items: "Ravi Traders\n10 bags cement". */
const NAME_LINE = new RegExp(`^[A-Z][^\\d,:;\\n]*\\n[ \\t]*\\d+(?:\\.\\d+)?[ \\t]*(?:(?:${UNITS})\\b[ \\t]*)?(?:of[ \\t]+)?[a-z]`);
/** A price left at the end of a name with no item: "Ravi Traders 50k". */
const AMOUNT_AFTER_NAME = /^(.*\S)\s+\d+(?:\.\d+)?(?:k|\s*(?:thousand|lakhs?|lacs?))(?:\s*(?:only|\/-))?$/i;

/** A break that always ends the customer's name. */
const HARD_BREAK = /\s*(?:[:\n;,]|\s-\s|\bwith\b|\bitems?\b|\bfor\s+(?=\d))/i;
/** Where a number followed by a word could start the first item. */
const NUMBER_START = /(?<=\S)\s+(?=\d+(?:\.\d+)?(?:\s*(?:x|×|\*))?\s+[a-z])/gi;
/** A price in the words, which only an item has: "at 450", "@ 450", "₹450", "10 x 450". "24x7" is a name. */
const PRICE_SIGNAL = /@|\bat\s+\d|₹|\brs\.?\s*\d|\brate\b|\bprice\b|\/-|\b(?!24\s*x\s*7\b)\d+\s*(?:x|×|\*)\s*\d/i;
/** What makes the words after a number an item rather than part of a name. */
const ITEM_SIGNAL = new RegExp(
  `^\\s*\\d+(?:\\.\\d+)?\\s*(?:x\\b|×|\\*|(?:${UNITS})\\b)|@|\\bat\\s+\\d|₹|\\brs\\.?\\s*\\d|\\brate\\b|\\bprice\\b|%|\\bgst\\b|\\/-`,
  "i"
);

/** Words after a grouped number that start the next item, not finish a price. */
const ITEM_AFTER =
  /^\s+(?:x\s*)?(?!(?:each|per|only|for|to|rupees|rs|inr|incl|including|inclusive|plus|excl|excluding|exclusive|gst|tax|igst|with|discount|disc|off|and|due|valid|payable|hsn|sac|ref|po)\b)[a-z]/i;

/** Units of time, as unitWord spells them: "3 days" for a website is work, not goods. */
const TIME_UNITS = new Set(["min", "hr", "day", "week", "month", "year"]);

/**
 * "… for Ravi Traders", "… to M/s Sri Balaji": a customer named after the
 * items. "M/s" or a business word marks it as a business.
 */
const TRAILING_CUSTOMER = new RegExp(
  `\\s+(?:for|to)\\s+((?:M\\/[sS]\\.?\\s+)[A-Z][\\w&.'-]*(?:\\s+(?:&\\s+)?[A-Z][\\w&.'-]*)*|[A-Z][\\w&.'-]*(?:\\s+[A-Z][\\w&.'-]*)*\\s+(?:&\\s+)?(?:${BUSINESS_WORDS})(?:\\s+(?:Pvt\\.?|Private|Ltd\\.?|Limited|LLP))*)$`
);

/** A status and nothing else, which no item is called. */
const BARE_STATUS = /^(?:pending|paid|overdue|unpaid|due|late|cancel(?:l?ed)?|sent|received)$/i;

/** Words saying how a bill that exists stands, not what is on a new one. */
const STATUS_WORD =
  /^(?:is|was|are|were|has|had|have|not|does|did|do|wrong|missing|still|got|shows?|paid|pending|overdue|unpaid|cancel(?:l?ed)?|sent|late|due|received|deleted|issued|copy|copies)\b/i;

/** Board words: an estimate on a task is not a quotation. */
const WORK_WORDS = /\b(?:tasks?|cards?|boards?|story\s+points?|sprints?|tickets?|projects?|stor(?:y|ies)|epics?)\b/i;

/** Not a customer: "this", "my last order". */
const OWN_THING = /^(?:this|that|it|these|those|my|our)\b/i;

/** How a bill is sent: "to Ravi on WhatsApp". Read from the whole message, as "email" is cut out as a label. */
const CHANNEL = /\b(?:on|via|through|over|by)\s+(?:whatsapp|e-?mail|mail|sms|text|message|link)\b/i;

/**
 * "10% discount on cement": a detail for a line already given, not a new line.
 * Only a piece with no quantity or price of its own, naming a line after "on"
 * or "for".
 */
function detailFor(line: InvoiceLineRequest, lines: InvoiceLineRequest[]): InvoiceLineRequest | null {
  if (line.quantity || line.price || line.loose) return null;
  const named = /^(?:on|for|to)\s+(?:the\s+)?(.+)$/i.exec(line.name);
  if (!named) return null;
  const wanted = nameWords(named[1]);
  const same = (l: InvoiceLineRequest) => nameWords(l.name).join(" ") === wanted.join(" ");
  // The exact name first: "on cement" means cement, not white cement.
  const exact = lines.find(same);
  if (exact) return exact;
  // Then one line named within it, or holding it: "on cement bags" is the
  // cement line, "on sarees" the silk saree line.
  const within = (outer: string[], inner: string[]) => inner.length > 0 && inner.every((w) => outer.includes(w));
  const partial = lines.filter((l) => within(wanted, nameWords(l.name)) || within(nameWords(l.name), wanted));
  if (partial.length === 1) return partial[0];
  // "On white cement bags" with cement and white cement: the longest name said.
  const said = partial.filter((l) => within(wanted, nameWords(l.name)));
  const longest = Math.max(...said.map((l) => nameWords(l.name).length));
  const best = said.filter((l) => nameWords(l.name).length === longest);
  return best.length === 1 ? best[0] : null;
}

/** A name's words, lower case and singular: "Cement Bags" → ["cement", "bag"]. */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}.]+/u)
    .filter(Boolean)
    .map((w) => w.replace(/ies$/, "y").replace(/(x|ch|sh|ss)es$/, "$1").replace(/(?<!s)s$/, ""));
}

/** The details a qualifying piece carries, without its name. */
function detailsOf(line: InvoiceLineRequest): Partial<InvoiceLineRequest> {
  const { discountPercent, discountAmount, taxRate, priceIncludesTax, hsn } = line;
  return Object.fromEntries(
    Object.entries({ discountPercent, discountAmount, taxRate, priceIncludesTax, hsn }).filter(([, v]) => v !== undefined)
  );
}

/**
 * Turns a message into a request for an invoice or a quotation, or null when it
 * is not one. Null is common and safe: the message carries on to the other
 * readers and the help index.
 */
export function parseInvoiceRequest(message: string): CreateInvoiceRequest | null {
  const original = message.trim();
  if (!original) return null;
  const firstLine = original.split(/\n/)[0].trim();
  if (ASKING.test(firstLine) || /\?\s*$/.test(firstLine)) return null;

  let text = strip(original, POLITE);
  const verbed = text.replace(VERB, "");
  text = strip(verbed, FILLER);
  const noun = DOC_NOUN.exec(text);
  if (!noun) return null;
  // "Invoice for X …" with no verb is still a request when it carries items.
  const hadVerb = verbed !== strip(original, POLITE);
  const word = noun[1].toLowerCase();
  const docType: BillDocType = /quot|estimate/.test(word) ? "quotation" : "invoice";
  text = text.slice(noun[0].length);
  // "… and send it on WhatsApp": sending comes after the bill is made, so it is
  // left out rather than read into the last item's name.
  text = text.replace(/[\s,]*\b(?:and|&)\s+(?:then\s+)?(?:send|e-?mail|mail|share|whatsapp)\b.*$/im, "");

  // Thousands separators would split one price into two pieces. Only a whole
  // grouped number counts ("12,500", "1,00,000"); "450,10 bags" is two items
  // with the space left out. So is "450,100 bricks": a grouped number followed
  // by a word that starts an item, rather than one that finishes a price.
  text = text.replace(/\b\d{1,3}(?:,\d{2,3})*,\d{3}\b/g, (n, at: number, whole: string) =>
    ITEM_AFTER.test(whole.slice(at + n.length)) ? n : n.replace(/,/g, "")
  );

  // "5 percent" is "5%".
  text = text.replace(/\b(\d+(?:\.\d+)?)\s*(?:percent|per\s+cent)\b/gi, "$1%");
  // "cgst 6% sgst 6%" is 12% GST. Only equal halves, so a typo is not added up.
  text = text.replace(SPLIT_GST, (said: string, a: string, b: string) => {
    const total = num(String(Number(a) + Number(b)));
    return num(a) === num(b) && GST_RATES.has(total) ? `${total}% gst` : said;
  });
  // "18 gst" is "18% gst".
  text = text.replace(RATE_BEFORE_GST, (said: string, n: string) => (GST_RATES.has(num(n)) ? `${n}% ` : said));

  const request: CreateInvoiceRequest = { kind: "create-invoice", docType, customer: "", lines: [] };

  const gstin = GSTIN.exec(text);
  if (gstin) {
    request.customerGstin = gstin[0].toUpperCase();
    text = cut(text, gstin);
  }
  const email = EMAIL.exec(text);
  if (email) {
    request.customerEmail = email[0].toLowerCase();
    text = cut(text, email);
  }
  const phone = PHONE.exec(text);
  if (phone) {
    request.customerPhone = phone[0].replace(/\D/g, "").slice(-10);
    text = cut(text, phone);
  }
  // Labels left behind by those details: "phone", "email:", "gstin -".
  text = text.replace(/\b(?:phone|mobile|mob|ph|email|e-mail|mail|gstin|gst\s*no\.?|gst\s*number)\s*[:#-]?\s*(?=[,;\n]|$|\s)/gi, " ");

  const typed = text.trim();
  const framed = bareCustomer(typed, /[:\n]/.test(noun[0]));
  const { customer, rest } = splitCustomer(framed);
  // "Create invoice Ravi Traders 50k": an amount with no item. The plan asks what for.
  request.customer = rest.trim() ? customer : (AMOUNT_AFTER_NAME.exec(customer)?.[1] ?? customer);
  if (request.customer && framed !== typed) request.customerBare = true;
  const customerSaid = !!request.customer;

  // "+" joins two items, except in "+ GST" / "+ 18% GST", which belongs to the line.
  const pieces = rest
    .split(/\n|;|,|\s+\+\s+(?!(?:\d{1,2}(?:\.\d{1,2})?\s*%\s*)?(?:gst|tax|igst)\b)|\band\s+(?=\d)/i)
    .map((piece) =>
      piece
        .replace(/^[\s:]+/, "")
        .replace(/^(?:\d+[.)]\s+|[-•*]\s*)/, "")
        // "for X with 10 cement", "invoice X for 10 cement": the joining word, not the item.
        .replace(/^(?:with\s+|items?\s*[:-]?\s*|for\s+(?=\d))/i, "")
        .trim()
    )
    .filter(Boolean);

  for (const said of pieces) {
    const piece = billTerms(said, request);
    if (billWide(piece, request)) continue;
    const line = parseLine(piece);
    if (!line) continue;
    const target = detailFor(line, request.lines);
    if (target) Object.assign(target, detailsOf(line));
    else request.lines.push(line);
  }

  // "invoice for X" alone, or without a verb and without items, is not enough to act on.
  if (!request.customer && request.lines.length === 0) return null;
  // "Send invoice for my last order", "send the bill for this": the paperwork
  // of a shop order, which the order answer gives, not a bill to raise.
  // "Send invoice to Ravi on WhatsApp" asks how to share one.
  if (request.lines.length === 0 && (OWN_THING.test(request.customer) || CHANNEL.test(original))) return null;
  if (!hadVerb && request.lines.length === 0) return null;
  // "Send bill to Ravi", "send the bill to accounts by 5": sending one that
  // exists, which help explains. "Draft a quote for the newsletter", "make a
  // quote of the day post": a name in lower case after "the" is not a customer.
  if (request.lines.length === 0 && (/^send\b/i.test(strip(original, POLITE)) || /^(?:the|a|an)\s/.test(request.customer))) {
    return null;
  }
  // "Quote 50 chairs for Ravi Traders", "bill 50 chairs to M/s Ravi Traders":
  // the customer said last, after a counted item. Only a business name, so
  // "sarees for Diwali", "trips to Pune" and "AMC for AC" stay items.
  const last = request.lines[request.lines.length - 1];
  const trailing = !request.customer && last?.quantity ? TRAILING_CUSTOMER.exec(last.name) : null;
  if (trailing && trailing.index > 0) {
    request.customer = trailing[1];
    last.name = last.name.slice(0, trailing.index);
  }
  const priced = request.lines.some((l) => l.price);
  // "Invoice 45 pending", "bill 3 overdue", "invoice 23 is wrong": a number and
  // a status, about a bill that exists. With a verb or a customer it is an item:
  // "create invoice for Ravi Traders, 500 copies".
  const status = (l: InvoiceLineRequest) => STATUS_WORD.test(l.name);
  if (!priced && !hadVerb && !customerSaid && request.lines.some(status)) return null;
  // "Invoice Ravi Traders 3 pending": a line that is nothing but a status.
  if (!priced && request.lines.some((l) => BARE_STATUS.test(l.name))) return null;
  // "Estimate 3 days for the website", "bill 2 hours to Ravi project": with no
  // verb, no customer and no price, a count of time is not a bill. "Bill 10
  // cement, 5 sand" and "quote 50 chairs" are.
  const counted = (l: InvoiceLineRequest) => !!l.quantity && !TIME_UNITS.has(l.unit ?? "");
  if (!hadVerb && !request.customer && !priced && !request.lines.some(counted)) return null;
  // "Add estimate 3 hours to the task", "estimate 5 story points": work, not a bill.
  if (!priced && !request.customer && WORK_WORDS.test(original)) return null;
  // With no customer, the words after the noun have to read as an item — a
  // quantity, a price or a rate. "Invoice from shop order", "send invoice on
  // WhatsApp" and "bill from another GSTIN" are questions, not bills.
  if (!request.customer && !request.lines.some((l) => l.quantity || l.price || l.taxRate)) return null;
  return request;
}
