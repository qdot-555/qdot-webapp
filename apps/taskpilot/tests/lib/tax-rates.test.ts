import { describe, expect, it } from "vitest";
import {
  DEFAULT_TAX_RATE,
  TAX_RATE_VALUES,
  deriveAmounts,
  taxBreakdown,
} from "@/lib/tax-rates";

describe("deriveAmounts", () => {
  it("returns nothing to show when there is no price to split", () => {
    expect(deriveAmounts("", "without", "18")).toBeNull();
    expect(deriveAmounts("   ", "without", "18")).toBeNull();
    expect(deriveAmounts("abc", "without", "18")).toBeNull();
    expect(deriveAmounts("100", "without", "abc")).toBeNull();
  });

  it("backs the taxable value out of a tax-inclusive price", () => {
    const amounts = deriveAmounts("100", "with", "18");
    expect(amounts).toEqual({
      taxableValue: "84.75",
      tax: "15.25",
      invoiceValue: "100.00",
      total: "100.00",
    });
  });

  it("adds the tax on top of a tax-exclusive price", () => {
    expect(deriveAmounts("100", "without", "18")).toEqual({
      taxableValue: "100.00",
      tax: "18.00",
      invoiceValue: "118.00",
      total: "118.00",
    });
  });

  /**
   * The case that sent me looking: rounding all three parts off the same
   * unrounded figures let a breakdown disagree with its own total.
   */
  it("keeps a breakdown that contradicts its total from happening", () => {
    const amounts = deriveAmounts("5.00", "without", "0.1")!;
    expect(amounts.taxableValue).toBe("5.00");
    expect(amounts.tax).toBe("0.01");
    // Not "5.00", which is what 5.00 + 0.01 used to add up to on screen.
    expect(amounts.total).toBe("5.01");
  });

  it("has the parts add up to the total at every rate on offer", () => {
    const prices = ["0.01", "0.05", "1.00", "5.00", "15.00", "45.00", "99.99",
      "118.00", "999.99", "1234.56", "5000.00"];
    for (const rate of TAX_RATE_VALUES) {
      for (const price of prices) {
        for (const mode of ["with", "without"] as const) {
          const a = deriveAmounts(price, mode, rate)!;
          expect(
            Number(a.taxableValue) + Number(a.tax),
            `₹${price} at ${rate}% ${mode} tax`
          ).toBeCloseTo(Number(a.total), 10);
        }
      }
    }
  });

  it("charges exactly what the seller typed when the price includes tax", () => {
    // The seller set the shelf price. Rounding may move the split between
    // taxable value and tax, but never the number the buyer pays.
    for (const rate of TAX_RATE_VALUES) {
      for (const price of ["0.01", "1.00", "7.77", "99.99", "1234.56"]) {
        expect(deriveAmounts(price, "with", rate)!.total).toBe(
          Number(price).toFixed(2)
        );
      }
    }
  });

  it("leaves a zero-rated item with no tax at all", () => {
    expect(deriveAmounts("250", "without", DEFAULT_TAX_RATE)).toEqual({
      taxableValue: "250.00",
      tax: "0.00",
      invoiceValue: "250.00",
      total: "250.00",
    });
  });
});

describe("taxBreakdown", () => {
  it("splits a rate into its halves the way an invoice states them", () => {
    expect(taxBreakdown(18)).toBe("9% CGST & 9% SGST, 18% IGST");
    expect(taxBreakdown(5)).toBe("2.5% CGST & 2.5% SGST, 5% IGST");
    expect(taxBreakdown(0)).toBe("0% CGST & 0% SGST, 0% IGST");
  });
});
