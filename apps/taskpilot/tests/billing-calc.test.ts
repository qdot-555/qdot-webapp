import { describe, expect, it } from "vitest";
import {
  amountInWords,
  computeDocument,
  computeLine,
  formatPaise,
  parseScaled,
  toPaise,
} from "@/lib/billing/calc";
import { addDays, paymentStatus } from "@/lib/billing/types";
import {
  formatDocumentNumber,
  parseSeriesNumber,
  readBillingSettings,
  billingSettingsSchema,
  DEFAULT_BILLING_SETTINGS,
} from "@/lib/billing/settings";
import { billingDocumentInputSchema, billingPaymentInputSchema, isIsoDate } from "@/lib/billing/validation";
import { stateCodeFromGstin } from "@/lib/billing/gst-states";

const line = (over: Partial<Parameters<typeof computeLine>[0]> = {}) => ({
  quantity: "1",
  unitPrice: "100",
  priceIncludesTax: false,
  discountPercent: "0",
  taxRate: "18",
  ...over,
});

describe("parseScaled / formatPaise", () => {
  it("reads decimals exactly and refuses extra places", () => {
    expect(parseScaled("12.5", 2)).toBe(1250);
    expect(parseScaled("0.001", 3)).toBe(1);
    expect(parseScaled("1.234", 2)).toBeNull();
    expect(parseScaled("-1", 2)).toBeNull();
    expect(parseScaled("abc", 2)).toBeNull();
  });

  it("formats paise, including negative round-off", () => {
    expect(formatPaise(123450)).toBe("1234.50");
    expect(formatPaise(5)).toBe("0.05");
    expect(formatPaise(-40)).toBe("-0.40");
    expect(toPaise("-0.40")).toBe(-40);
  });
});

describe("computeLine", () => {
  it("splits tax into CGST and SGST inside the state", () => {
    expect(computeLine(line(), false)).toMatchObject({
      taxableValue: "100.00",
      cgst: "9.00",
      sgst: "9.00",
      igst: "0.00",
      total: "118.00",
    });
  });

  it("charges IGST across states", () => {
    expect(computeLine(line(), true)).toMatchObject({ cgst: "0.00", igst: "18.00", total: "118.00" });
  });

  it("backs the taxable value out of a tax-inclusive price and keeps the total", () => {
    const l = computeLine(line({ unitPrice: "118", priceIncludesTax: true }), false);
    expect(l).toMatchObject({ taxableValue: "100.00", cgst: "9.00", sgst: "9.00", total: "118.00" });
  });

  it("keeps an awkward inclusive price adding up to itself", () => {
    const l = computeLine(line({ unitPrice: "99.99", priceIncludesTax: true, taxRate: "5" }), false);
    expect(toPaise(l.taxableValue) + toPaise(l.cgst) + toPaise(l.sgst)).toBe(9999);
  });

  it("splits an inclusive price into two equal halves that still add up", () => {
    const l = computeLine(line({ unitPrice: "100.08", priceIncludesTax: true }), false);
    expect(l).toMatchObject({ taxableValue: "84.82", cgst: "7.63", sgst: "7.63", total: "100.08" });
  });

  it("applies the discount before tax", () => {
    expect(computeLine(line({ quantity: "2", discountPercent: "10" }), false)).toMatchObject({
      gross: "200.00",
      discountAmount: "20.00",
      taxableValue: "180.00",
      total: "212.40",
    });
  });

  it("handles fractional quantities", () => {
    expect(computeLine(line({ quantity: "1.5", unitPrice: "33.33", taxRate: "0" }), false).total).toBe("50.00");
  });
});

describe("computeDocument", () => {
  it("totals lines and rounds to the rupee when asked", () => {
    const { totals } = computeDocument(
      [line({ unitPrice: "10.10" }), line({ unitPrice: "5", taxRate: "5" })],
      { interstate: false, roundOff: true }
    );
    // 10.10 + 1.82 (0.91 × 2) + 5 + 0.26 (0.13 × 2) = 17.18 → 17.00
    expect(totals.taxableTotal).toBe("15.10");
    expect(totals.taxTotal).toBe("2.08");
    expect(totals.roundOff).toBe("-0.18");
    expect(totals.total).toBe("17.00");
  });

  it("sums a tax-inclusive bill's subtotal and discount without tax", () => {
    const { totals } = computeDocument([line({ unitPrice: "118", priceIncludesTax: true, discountPercent: "10" })], {
      interstate: false,
      roundOff: false,
    });
    // 118 less 10% = 106.20 paid, of which 90.00 is taxable: 100.00 − 10.00.
    expect(totals).toMatchObject({ subtotal: "100.00", discountTotal: "10.00", taxableTotal: "90.00", total: "106.20" });
  });

  it("never shows a discount on a tax-inclusive bill that has none", () => {
    for (let paise = 1; paise <= 20000; paise += 7) {
      for (const interstate of [false, true]) {
        const { totals } = computeDocument(
          [line({ unitPrice: (paise / 100).toFixed(2), priceIncludesTax: true })],
          { interstate, roundOff: false }
        );
        expect(totals.discountTotal).toBe("0.00");
        expect(totals.subtotal).toBe(totals.taxableTotal);
      }
    }
  });

  it("leaves the exact total alone without round-off", () => {
    const { totals } = computeDocument([line({ unitPrice: "10.10" })], { interstate: true, roundOff: false });
    expect(totals).toMatchObject({ igstTotal: "1.82", roundOff: "0.00", total: "11.92" });
  });

  it("stays exact where a float product would not", () => {
    // 1000000.001 × 999999.99 = 999999990999.99999 — float multiplication gets
    // the paise wrong here; the BigInt path rounds it to the paisa.
    const { totals } = computeDocument(
      [line({ quantity: "1000000.001", unitPrice: "999999.99", taxRate: "0" })],
      { interstate: false, roundOff: false }
    );
    expect(totals.total).toBe("999999991000.00");
  });

  it("flags totals too big for the database instead of storing them wrong", () => {
    const opts = { interstate: false, roundOff: false };
    expect(computeDocument([line({ unitPrice: "100" })], opts).tooLarge).toBe(false);
    expect(
      computeDocument([line({ quantity: "9999999", unitPrice: "9999999999.99", taxRate: "0" })], opts)
        .tooLarge
    ).toBe(true);
  });

  it("flags a subtotal too big to store even when a discount brings the total down", () => {
    const huge = line({ quantity: "60", unitPrice: "9999999999.99", discountPercent: "100", taxRate: "0" });
    const result = computeDocument([huge, huge], { interstate: false, roundOff: false });
    expect(result.totals.total).toBe("0.00");
    expect(result.tooLarge).toBe(true);
  });

  it("taxes additional charges and counts them in the GST totals", () => {
    const { charges, totals } = computeDocument([line({ unitPrice: "1000" })], {
      interstate: false,
      roundOff: false,
      charges: [{ name: "Shipping", amount: "100", taxRate: "18" }],
    });
    expect(charges[0]).toMatchObject({ amount: "100.00", cgst: "9.00", sgst: "9.00", total: "118.00" });
    // Items alone: the subtotal leaves the charge out; taxable and tax take it in.
    expect(totals).toMatchObject({ subtotal: "1000.00", taxableTotal: "1100.00", taxTotal: "198.00", total: "1298.00" });
  });

  it("takes the extra discount off before tax, and refuses one bigger than the taxable value", () => {
    const opts = { interstate: true, roundOff: true };
    const { totals, lines } = computeDocument([line({ unitPrice: "1000" })], { ...opts, extraDiscount: "50.40" });
    // 1000 − 50.40 = 949.60 taxable; IGST 18% = 170.928 → 170.93; 1120.53 → 1121
    expect(totals).toMatchObject({
      taxableTotal: "949.60",
      igstTotal: "170.93",
      extraDiscount: "50.40",
      roundOff: "0.47",
      total: "1121.00",
    });
    expect(lines[0]).toMatchObject({ extraDiscount: "50.40", taxableValue: "949.60", igst: "170.93" });
    // Against the taxable 10, not the 11.80 with tax.
    expect(computeDocument([line({ unitPrice: "10" })], { ...opts, extraDiscount: "11" }).discountTooLarge).toBe(true);
    expect(computeDocument([line({ unitPrice: "10" })], { ...opts, extraDiscount: "10" }).discountTooLarge).toBe(false);
  });

  it("spreads the extra discount over lines and charges, adding up exactly", () => {
    const { lines, charges, totals } = computeDocument(
      [line({ unitPrice: "100" }), line({ unitPrice: "200", taxRate: "5" })],
      { interstate: false, roundOff: false, extraDiscount: "10", charges: [{ name: "Shipping", amount: "33.33", taxRate: "18" }] }
    );
    const shares = [...lines.map((l) => toPaise(l.extraDiscount)), toPaise(charges[0].amount) - toPaise(charges[0].taxableValue)];
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);
    // 10 over 333.33, by value: 3.00, 6.00, 1.00 (0.9999… takes the leftover paisa).
    expect(shares).toEqual([300, 600, 100]);
    expect(charges[0]).toMatchObject({ amount: "33.33", taxableValue: "32.33", cgst: "2.91", sgst: "2.91" });
    // Tax is on the reduced values: 97 @18%, 194 @5%, 32.33 @18%.
    expect(lines[0]).toMatchObject({ taxableValue: "97.00", cgst: "8.73", sgst: "8.73" });
    expect(lines[1]).toMatchObject({ taxableValue: "194.00", cgst: "4.85", sgst: "4.85" });
    expect(totals.taxableTotal).toBe("323.33");
    expect(toPaise(totals.total)).toBe(
      [...lines, ...charges].reduce((a, x) => a + toPaise(x.total), 0)
    );
  });
});

describe("paymentStatus", () => {
  const doc = { status: "active", total: "100.00", amountPaid: "0.00", dueDate: "2026-01-10" };
  it("derives the status from what was paid and when it was due", () => {
    expect(paymentStatus(doc, "2026-01-01")).toBe("unpaid");
    expect(paymentStatus({ ...doc, amountPaid: "40.00" }, "2026-01-01")).toBe("partial");
    expect(paymentStatus({ ...doc, amountPaid: "40.00" }, "2026-02-01")).toBe("overdue");
    expect(paymentStatus({ ...doc, amountPaid: "100.00" }, "2026-02-01")).toBe("paid");
    expect(paymentStatus({ ...doc, status: "cancelled" })).toBe("cancelled");
  });
});

describe("helpers", () => {
  it("writes amounts in Indian words", () => {
    expect(amountInWords("120000.50")).toBe("One Lakh Twenty Thousand Rupees and Fifty Paise Only");
    expect(amountInWords("0")).toBe("Zero Rupees Only");
    expect(amountInWords("12345678")).toBe(
      "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Rupees Only"
    );
  });

  it("takes the seller's state from the list, never Foreign Country", () => {
    const ok = (stateCode: string) => billingSettingsSchema.safeParse({ ...DEFAULT_BILLING_SETTINGS, stateCode }).success;
    expect(ok("")).toBe(true);
    expect(ok("29")).toBe(true);
    expect(ok("96")).toBe(false);
    expect(ok("00")).toBe(false);
  });

  it("numbers documents per financial year", () => {
    expect(formatDocumentNumber("INV", "2025-26", 7)).toBe("INV/25-26/0007");
  });

  it("reads a typed number back into its year and place in the series", () => {
    expect(parseSeriesNumber("INV", "INV/25-26/0050")).toEqual({ fy: "2025-26", sequence: 50 });
    expect(parseSeriesNumber("INV", "INV/26-27/12345")).toEqual({ fy: "2026-27", sequence: 12345 });
    expect(parseSeriesNumber("INV", "INV/25-27/0050")).toBeNull();
    expect(parseSeriesNumber("INV", "INV/25-26/50")).toBeNull();
    expect(parseSeriesNumber("INV", "BILL/25-26/0050")).toBeNull();
    expect(parseSeriesNumber("INV", "INV/25-26/0000")).toBeNull();
  });

  it("reads the state off a GSTIN", () => {
    expect(stateCodeFromGstin("29ABCDE1234F1Z5")).toBe("29");
    expect(stateCodeFromGstin("99ABCDE1234F1Z5")).toBeNull();
  });

  it("falls back to defaults for a bad settings blob", () => {
    expect(readBillingSettings({ billing: { invoicePrefix: "!!" } })).toEqual(DEFAULT_BILLING_SETTINGS);
    expect(readBillingSettings({ billing: "not an object" })).toEqual(DEFAULT_BILLING_SETTINGS);
    expect(readBillingSettings(null)).toEqual(DEFAULT_BILLING_SETTINGS);
    expect(readBillingSettings({ billing: { invoicePrefix: "BILL" } }).invoicePrefix).toBe("BILL");
  });

  it("falls back one field at a time, keeping the good ones beside a bad one", () => {
    const read = readBillingSettings({
      billing: {
        invoicePrefix: "!!",
        quotationPrefix: "EST",
        defaultDueDays: "soon",
        quotationValidDays: 7,
        roundOff: false,
        bank: { accountNumber: "123456789", ifsc: "not-an-ifsc", upiId: "shop@okbank" },
      },
    });
    expect(read).toMatchObject({
      invoicePrefix: "INV",
      quotationPrefix: "EST",
      defaultDueDays: 15,
      quotationValidDays: 7,
      roundOff: false,
    });
    expect(read.bank).toEqual({ ...DEFAULT_BILLING_SETTINGS.bank, accountNumber: "123456789", upiId: "shop@okbank" });
  });

  it("keeps a prefix saved when longer ones were allowed, but saves only short ones", () => {
    expect(readBillingSettings({ billing: { invoicePrefix: "ACMEBILLS" } }).invoicePrefix).toBe("ACMEBILLS");
    expect(readBillingSettings({ billing: { invoicePrefix: "ABCDEFGHIJKLM" } }).invoicePrefix).toBe("INV");
    const write = (invoicePrefix: string) =>
      billingSettingsSchema.safeParse({ ...DEFAULT_BILLING_SETTINGS, invoicePrefix }).success;
    expect(write("ACME")).toBe(true);
    expect(write("ACMEB")).toBe(true);
    expect(write("ACMEBI")).toBe(false);
  });
});

describe("dates", () => {
  it("accepts real dates only", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-13-45")).toBe(false);
    expect(isIsoDate("2026-4-1")).toBe(false);
  });

  it("adds days to a date, and gives nothing for a half-typed one", () => {
    expect(addDays("2026-03-25", 15)).toBe("2026-04-09");
    expect(addDays("", 15)).toBe("");
  });

  it("refuses a year no invoice could have", () => {
    expect(isIsoDate("2000-01-01")).toBe(true);
    expect(isIsoDate("2099-12-31")).toBe(true);
    // Its number would read as FY 2025-26's.
    expect(isIsoDate("1925-06-01")).toBe(false);
    expect(isIsoDate("0026-04-01")).toBe(false);
    expect(isIsoDate("9999-04-01")).toBe(false);
  });

  it("refuses an impossible date on a document or a payment", () => {
    const doc = {
      customerId: "00000000-0000-4000-8000-000000000000",
      issueDate: "2026-02-30",
      placeOfSupply: "29",
      lines: [{ name: "Item", ...line() }],
    };
    const parsed = billingDocumentInputSchema.safeParse(doc);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]).toMatchObject({ path: ["issueDate"] });
    expect(billingDocumentInputSchema.safeParse({ ...doc, issueDate: "2026-02-28" }).success).toBe(true);
    expect(
      billingDocumentInputSchema.safeParse({
        ...doc,
        issueDate: "2026-02-28",
        transport: { ewayBillDate: "2026-04-31" },
      }).success
    ).toBe(false);
    expect(
      billingPaymentInputSchema.safeParse({ amount: "10", paidOn: "2026-13-45", mode: "cash" }).success
    ).toBe(false);
  });
});
