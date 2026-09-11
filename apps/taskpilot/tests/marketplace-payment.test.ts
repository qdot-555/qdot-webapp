import { describe, expect, it } from "vitest";
import {
  BANKS,
  EMPTY_PAYMENT,
  PAYMENT_OPTIONS,
  UPI_APPS,
  cardBrand,
  cardDetail,
  cardDigits,
  cardProblems,
  formatCardNumber,
  isCardNumber,
  isCvv,
  isFutureExpiry,
  isUpiId,
  parseExpiry,
  passesLuhn,
  paymentChoice,
  paymentSummary,
  upiAppLabel,
  type CardDraft,
  type PaymentDraft,
} from "@/app/marketplace/shop/payment";

/** Test card numbers the networks publish for exactly this purpose. */
const VISA = "4111111111111111";
const MASTERCARD = "5555555555554444";
const AMEX = "378282246310005";
const RUPAY = "6521111111111111";

/** A fixed "now", so an expiry test does not start failing in a few years. */
const NOW = new Date("2026-09-05T10:00:00.000Z");

function card(over: Partial<CardDraft> = {}): CardDraft {
  return { number: VISA, name: "Asha Rao", expiry: "08/29", cvv: "123", ...over };
}

function draft(over: Partial<PaymentDraft> = {}): PaymentDraft {
  return { ...EMPTY_PAYMENT, ...over };
}

describe("the methods on offer", () => {
  it("names the four ways an Indian buyer pays, each with a hint", () => {
    expect(PAYMENT_OPTIONS.map((option) => option.value)).toEqual([
      "upi",
      "card",
      "netbanking",
      "cod",
    ]);
    for (const option of PAYMENT_OPTIONS) {
      expect(option.label).toBeTruthy();
      expect(option.hint).toBeTruthy();
    }
  });

  it("offers the UPI apps a buyer here actually has, and a way out", () => {
    const ids = UPI_APPS.map((app) => app.id);
    expect(ids).toContain("phonepe");
    expect(ids).toContain("gpay");
    expect(ids).toContain("paytm");
    expect(ids.at(-1)).toBe("other");
    expect(upiAppLabel("phonepe")).toBe("PhonePe");
    expect(upiAppLabel("gpay")).toBe("Google Pay");
  });

  it("names a bank that is not on the list, so the list is never a dead end", () => {
    expect(BANKS.at(-1)).toBe("Another bank");
  });
});

describe("isUpiId", () => {
  it("takes the shapes banks and apps actually hand out", () => {
    expect(isUpiId("ravi@okhdfcbank")).toBe(true);
    expect(isUpiId("9876543210@ybl")).toBe(true);
    expect(isUpiId("asha.rao@okaxis")).toBe(true);
    expect(isUpiId("  ravi@paytm  ")).toBe(true);
  });

  it("turns down what a typo looks like", () => {
    expect(isUpiId("ravi")).toBe(false);
    expect(isUpiId("ravi@")).toBe(false);
    expect(isUpiId("@okhdfcbank")).toBe(false);
    expect(isUpiId("ravi@@ybl")).toBe(false);
    expect(isUpiId("ravi@1bank")).toBe(false);
    expect(isUpiId("")).toBe(false);
  });
});

describe("card numbers", () => {
  it("reads a number typed with spaces or dashes", () => {
    expect(cardDigits("4111-1111 1111 1111")).toBe(VISA);
  });

  it("shows it back in fours, the way it is printed on the card", () => {
    expect(formatCardNumber(VISA)).toBe("4111 1111 1111 1111");
    expect(formatCardNumber("41111")).toBe("4111 1");
  });

  it("names the brand off the leading digits", () => {
    expect(cardBrand(VISA)).toBe("Visa");
    expect(cardBrand(MASTERCARD)).toBe("Mastercard");
    expect(cardBrand(AMEX)).toBe("American Express");
    expect(cardBrand("36000000000008")).toBe("Diners Club");
    expect(cardBrand("")).toBe("Card");
  });

  it("calls a 65 card RuPay, because in an Indian shop it almost always is", () => {
    expect(cardBrand(RUPAY)).toBe("RuPay");
    expect(cardBrand("6011111111111117")).toBe("RuPay");
  });

  it("catches a mistyped digit with the checksum the number carries", () => {
    expect(passesLuhn(VISA)).toBe(true);
    // The same number with one digit changed.
    expect(passesLuhn("4111111111111112")).toBe(false);
  });

  it("wants a plausible length as well as a passing checksum", () => {
    expect(isCardNumber(VISA)).toBe(true);
    expect(isCardNumber(AMEX)).toBe(true);
    expect(isCardNumber("4111")).toBe(false);
    expect(isCardNumber("41111111111111111111111")).toBe(false);
  });
});

describe("expiry", () => {
  it("reads MM/YY however it was typed", () => {
    expect(parseExpiry("08/29")).toEqual({ month: 8, year: 2029 });
    expect(parseExpiry("0829")).toEqual({ month: 8, year: 2029 });
  });

  it("has no thirteenth month", () => {
    expect(parseExpiry("13/29")).toBeNull();
    expect(parseExpiry("00/29")).toBeNull();
    expect(parseExpiry("8/29")).toBeNull();
  });

  it("counts the month a card expires in as still good", () => {
    expect(isFutureExpiry("09/26", NOW)).toBe(true);
  });

  it("turns down a month that has been and gone", () => {
    expect(isFutureExpiry("08/26", NOW)).toBe(false);
    expect(isFutureExpiry("12/24", NOW)).toBe(false);
  });
});

describe("isCvv", () => {
  it("wants three digits on most cards and four on an Amex", () => {
    expect(isCvv("123", VISA)).toBe(true);
    expect(isCvv("1234", VISA)).toBe(false);
    expect(isCvv("1234", AMEX)).toBe(true);
    expect(isCvv("123", AMEX)).toBe(false);
  });
});

describe("cardProblems", () => {
  it("finds nothing wrong with a card that is filled in properly", () => {
    expect(cardProblems(card(), NOW)).toEqual({});
  });

  it("says which box is wrong, not just that something is", () => {
    const problems = cardProblems(
      card({ number: "4111111111111112", expiry: "01/20", cvv: "1" }),
      NOW
    );
    expect(Object.keys(problems).sort()).toEqual(["cvv", "expiry", "number"]);
    expect(problems.name).toBeUndefined();
  });

  it("asks for a name, since a card has one printed on it", () => {
    expect(cardProblems(card({ name: " " }), NOW).name).toBeTruthy();
  });
});

describe("cardDetail", () => {
  it("keeps the brand and the last four digits, which is what a buyer recognises", () => {
    expect(cardDetail(VISA)).toBe("Visa ending 1111");
    expect(cardDetail(MASTERCARD)).toBe("Mastercard ending 4444");
  });

  it("never gives back the number itself", () => {
    const detail = cardDetail(VISA);
    expect(detail).not.toContain(VISA);
    // Only the last four may appear, and only once.
    expect(detail.replace(/\D/g, "")).toBe("1111");
  });
});

describe("paymentChoice", () => {
  it("is nothing until a UPI buyer has said which app", () => {
    expect(paymentChoice(draft({ method: "upi" }), NOW)).toBeNull();
    expect(paymentChoice(draft({ method: "upi", upiApp: "phonepe" }), NOW)).toEqual({
      method: "upi",
      detail: "PhonePe",
    });
  });

  it("takes a typed UPI ID only once it is one", () => {
    expect(
      paymentChoice(draft({ method: "upi", upiApp: "id", upiId: "ravi@" }), NOW)
    ).toBeNull();
    expect(
      paymentChoice(
        draft({ method: "upi", upiApp: "id", upiId: " ravi@okhdfcbank " }),
        NOW
      )
    ).toEqual({ method: "upi", detail: "ravi@okhdfcbank" });
  });

  it("is nothing while any card box is wrong", () => {
    expect(
      paymentChoice(draft({ method: "card", card: card({ cvv: "1" }) }), NOW)
    ).toBeNull();
  });

  it("puts only the brand and last four on a card order", () => {
    const chosen = paymentChoice(draft({ method: "card", card: card() }), NOW);
    expect(chosen).toEqual({ method: "card", detail: "Visa ending 1111" });
    expect(JSON.stringify(chosen)).not.toContain(VISA);
    expect(JSON.stringify(chosen)).not.toContain("Asha Rao");
    expect(JSON.stringify(chosen)).not.toContain("123");
  });

  it("is nothing until a net banking buyer has picked their bank", () => {
    expect(paymentChoice(draft({ method: "netbanking" }), NOW)).toBeNull();
    expect(
      paymentChoice(draft({ method: "netbanking", bank: "HDFC Bank" }), NOW)
    ).toEqual({ method: "netbanking", detail: "HDFC Bank" });
  });

  it("is ready straight away for cash on delivery, since there is nothing to ask", () => {
    expect(paymentChoice(draft({ method: "cod" }), NOW)).toEqual({
      method: "cod",
      detail: "",
    });
  });

  it("keeps what was typed when the buyer switches method and comes back", () => {
    const typed = draft({ method: "card", card: card(), bank: "Axis Bank" });
    expect(paymentChoice({ ...typed, method: "netbanking" }, NOW)).toEqual({
      method: "netbanking",
      detail: "Axis Bank",
    });
    expect(paymentChoice(typed, NOW)).toEqual({
      method: "card",
      detail: "Visa ending 1111",
    });
  });
});

describe("paymentSummary", () => {
  it("reads as the method and the one thing worth adding about it", () => {
    expect(paymentSummary({ method: "upi", detail: "PhonePe" })).toBe(
      "UPI · PhonePe"
    );
    expect(paymentSummary({ method: "card", detail: "Visa ending 1111" })).toBe(
      "Card · Visa ending 1111"
    );
  });

  it("says just the method when there is nothing to add", () => {
    expect(paymentSummary({ method: "cod", detail: "" })).toBe("Cash on delivery");
  });
});
