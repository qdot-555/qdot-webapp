/**
 * What the buyer chose to pay with, and what can honestly be kept about it.
 *
 * Nothing here charges anything. There is no gateway behind this shop, and the
 * checkout says so in as many words. What this module does is take the buyer's
 * choice seriously enough to check it — a UPI ID that is not a UPI ID, a card
 * number that fails its own checksum, an expiry that has already passed — so the
 * seller is told something usable rather than whatever was typed.
 *
 * The one rule that is not negotiable: a card number never leaves this module.
 * `cardDetail()` returns the brand and the last four digits, which is what a
 * buyer needs to recognise which card they meant, and that is all that is ever
 * put on an order. The number itself, the name and the CVV are used to validate
 * the form and then dropped with the component's state.
 *
 * Pure — no React, no storage — so the checkout, the order and the tests all
 * agree about what is valid.
 */

export type PaymentMethod = "upi" | "card" | "netbanking" | "cod";

export interface PaymentOption {
  value: PaymentMethod;
  label: string;
  /** One line saying what it means, since some of these look alike. */
  hint: string;
}

export const PAYMENT_OPTIONS: PaymentOption[] = [
  { value: "upi", label: "UPI", hint: "PhonePe, Google Pay, Paytm or any UPI app" },
  { value: "card", label: "Card", hint: "Credit, debit or RuPay card" },
  { value: "netbanking", label: "Net banking", hint: "Pay from your bank account" },
  {
    value: "cod",
    label: "Cash on delivery",
    hint: "Pay the delivery agent when it arrives",
  },
];

export function paymentLabel(method: PaymentMethod): string {
  return (
    PAYMENT_OPTIONS.find((option) => option.value === method)?.label ?? "Payment"
  );
}

/* -- UPI ------------------------------------------------------------------ */

/**
 * The apps a buyer here actually has on their phone.
 *
 * `id` is the app's own name rather than a package name, because nothing is
 * launched — the choice is recorded so the seller knows which app the money will
 * arrive from.
 */
export const UPI_APPS = [
  { id: "phonepe", label: "PhonePe" },
  { id: "gpay", label: "Google Pay" },
  { id: "paytm", label: "Paytm" },
  { id: "bhim", label: "BHIM UPI" },
  { id: "amazonpay", label: "Amazon Pay" },
  { id: "other", label: "Any other UPI app" },
] as const;

export type UpiApp = (typeof UPI_APPS)[number]["id"];

export function upiAppLabel(app: string): string {
  return UPI_APPS.find((row) => row.id === app)?.label ?? "UPI";
}

/**
 * A UPI ID: a handle, then the bank or app's own suffix — "ravi@okhdfcbank".
 *
 * Deliberately loose about the handle, because banks allow phone numbers, names
 * and dots in it, and strict about the shape, because that is the part a typo
 * shows up in.
 */
const UPI_ID = /^[a-zA-Z0-9](?:[a-zA-Z0-9.\-_]{1,60})@[a-zA-Z][a-zA-Z0-9.\-]{1,30}$/;

export function isUpiId(value: string): boolean {
  return UPI_ID.test(value.trim());
}

/* -- Net banking ---------------------------------------------------------- */

/** The banks most orders here come from, then a way out for the rest. */
export const BANKS = [
  "State Bank of India",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Bank of Baroda",
  "Punjab National Bank",
  "Canara Bank",
  "Union Bank of India",
  "IDBI Bank",
  "Another bank",
] as const;

/* -- Cards ---------------------------------------------------------------- */

/** Just the digits, so a number typed with spaces or dashes still reads. */
export function cardDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** "4111111111111111" → "4111 1111 1111 1111", as the box shows it back. */
export function formatCardNumber(value: string): string {
  return (cardDigits(value).match(/.{1,4}/g) ?? []).join(" ").slice(0, 23);
}

/**
 * The brand, off the leading digits — the same prefixes the networks publish.
 *
 * RuPay is checked before Discover's overlapping 65 range because this is an
 * Indian shop, where a 65 card is almost always RuPay.
 */
export function cardBrand(value: string): string {
  const digits = cardDigits(value);
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return "Mastercard";
  if (/^(60|65|81|82|508)/.test(digits)) return "RuPay";
  if (/^3[47]/.test(digits)) return "American Express";
  if (/^3(0[0-5]|[68])/.test(digits)) return "Diners Club";
  return "Card";
}

/**
 * The Luhn check every card number carries, so a mistyped digit is caught in the
 * form rather than by the seller a day later.
 */
export function passesLuhn(value: string): boolean {
  const digits = cardDigits(value);
  if (digits.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = digits.charCodeAt(i) - 48;
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

export function isCardNumber(value: string): boolean {
  const digits = cardDigits(value);
  return digits.length >= 13 && digits.length <= 19 && passesLuhn(value);
}

/** "0826" or "08/26" → { month: 8, year: 2026 }, or null for anything else. */
export function parseExpiry(value: string): { month: number; year: number } | null {
  const digits = cardDigits(value);
  if (digits.length !== 4) return null;
  const month = Number(digits.slice(0, 2));
  if (month < 1 || month > 12) return null;
  // Two digits, so the century is the one we are in — a card cannot expire in
  // 1926, and one expiring in 2126 is not this decade's problem.
  return { month, year: 2000 + Number(digits.slice(2)) };
}

/** Valid, and not already past. The month it expires in still counts. */
export function isFutureExpiry(value: string, now = new Date()): boolean {
  const parsed = parseExpiry(value);
  if (!parsed) return false;
  const end = new Date(parsed.year, parsed.month, 1);
  return end.getTime() > now.getTime();
}

/** Three digits, or four on an Amex. */
export function isCvv(value: string, cardNumber = ""): boolean {
  const digits = cardDigits(value);
  const wanted = cardBrand(cardNumber) === "American Express" ? 4 : 3;
  return digits.length === wanted;
}

export function isCardName(value: string): boolean {
  return value.trim().length >= 2;
}

export interface CardDraft {
  number: string;
  name: string;
  expiry: string;
  cvv: string;
}

/** Which boxes are wrong, keyed the way the form is, so each says its own bit. */
export function cardProblems(
  card: CardDraft,
  now = new Date()
): Partial<Record<keyof CardDraft, string>> {
  const problems: Partial<Record<keyof CardDraft, string>> = {};
  if (!isCardNumber(card.number)) problems.number = "Check the card number";
  if (!isCardName(card.name)) problems.name = "Name as printed on the card";
  if (!isFutureExpiry(card.expiry, now)) problems.expiry = "MM/YY, and not past";
  if (!isCvv(card.cvv, card.number)) problems.cvv = "The code on the back";
  return problems;
}

/**
 * The only thing about a card that is ever kept: "Visa ending 1111".
 *
 * Not the number, not the name, not the CVV. A buyer looking at last week's order
 * needs to know which card they used, and the last four digits say that.
 */
export function cardDetail(number: string): string {
  const digits = cardDigits(number);
  return `${cardBrand(digits)} ending ${digits.slice(-4)}`;
}

/* -- The choice as a whole ------------------------------------------------ */

/**
 * What the buyer picked, ready to be put on an order: the method, and the one
 * line about it that is worth keeping.
 */
export interface PaymentChoice {
  method: PaymentMethod;
  /** "PhonePe", "ravi@okhdfcbank", "Visa ending 1111", "HDFC Bank", or "". */
  detail: string;
}

/** "UPI · PhonePe", or just "Cash on delivery" when there is nothing to add. */
export function paymentSummary(choice: PaymentChoice): string {
  const label = paymentLabel(choice.method);
  return choice.detail ? `${label} · ${choice.detail}` : label;
}

/**
 * Everything the payment step can be part-way through.
 *
 * One draft rather than a state per method, so switching from UPI to card and
 * back does not lose what was already typed, and so the whole step's validity is
 * one function of one value.
 */
export interface PaymentDraft {
  method: PaymentMethod;
  /** A UPI app, "id" when the buyer would rather type a UPI ID, or nothing yet. */
  upiApp: UpiApp | "id" | "";
  upiId: string;
  card: CardDraft;
  bank: string;
}

export const EMPTY_CARD: CardDraft = { number: "", name: "", expiry: "", cvv: "" };

export const EMPTY_PAYMENT: PaymentDraft = {
  method: "upi",
  upiApp: "",
  upiId: "",
  card: EMPTY_CARD,
  bank: "",
};

/**
 * The draft as something an order can carry — or null while it is not finished.
 *
 * Null is what keeps "Place order" disabled. A method on its own is not a choice:
 * "UPI" without an app is the buyer half-way through the sentence, and an order
 * that only says "UPI" is no use to the seller.
 */
export function paymentChoice(
  draft: PaymentDraft,
  now = new Date()
): PaymentChoice | null {
  switch (draft.method) {
    case "upi":
      if (draft.upiApp === "id") {
        return isUpiId(draft.upiId)
          ? { method: "upi", detail: draft.upiId.trim() }
          : null;
      }
      return draft.upiApp
        ? { method: "upi", detail: upiAppLabel(draft.upiApp) }
        : null;
    case "card":
      return Object.keys(cardProblems(draft.card, now)).length === 0
        ? // Only the brand and the last four digits, which is all that is kept.
          { method: "card", detail: cardDetail(draft.card.number) }
        : null;
    case "netbanking":
      return draft.bank ? { method: "netbanking", detail: draft.bank } : null;
    case "cod":
      // There is nothing else to ask: the money changes hands at the door.
      return { method: "cod", detail: "" };
  }
}
