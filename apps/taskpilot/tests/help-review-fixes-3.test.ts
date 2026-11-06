import { describe, expect, it } from "vitest";
import { billingQuestion } from "@/lib/help/billing-answer";
import { planLine } from "@/lib/help/invoice-action";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";
import { isOrderQuestion } from "@/lib/help/order-answer";

const cement = { id: "i1", type: "product", name: "Cement", hsn: "2523", unit: "bag", taxRate: "18", sellingPrice: "450", priceIncludesTax: false };

describe("a rate said with which way it goes", () => {
  it("reads 'incl. 18% GST' as a price with GST in it", () => {
    for (const q of [
      "create invoice for Ravi Traders, 10 cement at 450 incl. 18% GST",
      "create invoice for Ravi Traders, 10 cement at 450 including 18% GST",
    ]) {
      expect(parseInvoiceRequest(q)?.lines, q).toEqual([
        { name: "cement", quantity: "10", price: "450", taxRate: "18", priceIncludesTax: true },
      ]);
    }
  });

  it("reads '+ 18% GST' and '+ GST' as GST on top, on the same line", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, 10 cement at 450 + 18% GST")?.lines).toEqual([
      { name: "cement", quantity: "10", price: "450", taxRate: "18", priceIncludesTax: false },
    ]);
    expect(parseInvoiceRequest("create invoice for Ravi, 10 Cement bag at 450 + GST")?.lines).toEqual([
      { name: "Cement bag", quantity: "10", price: "450", priceIncludesTax: false },
    ]);
  });

  it("still splits two items joined by +", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, 10 cement at 450 + 5 sand at 50")?.lines).toHaveLength(2);
  });

  it("reads a bill-wide rate said with its direction", () => {
    const r = parseInvoiceRequest("create invoice for Ravi, 10 cement at 450, 18% GST included");
    expect(r).toMatchObject({ defaultTaxRate: "18", pricesIncludeTax: true });
    expect(r?.lines).toHaveLength(1);
  });
});

describe("a discount said on its own", () => {
  it("applies to the whole bill instead of being dropped", () => {
    const r = parseInvoiceRequest("create invoice for Ravi Traders, 10 cement at 450, 5% discount");
    expect(r?.defaultDiscountPercent).toBe("5");
    expect(r?.lines).toEqual([{ name: "cement", quantity: "10", price: "450" }]);
    expect(planLine(r!.lines[0], cement, r!)).toMatchObject({ discountPercent: "5" });
  });

  it("lets a line's own discount win", () => {
    const r = parseInvoiceRequest("create invoice for Ravi, 10 cement at 450 10% off, discount 5%");
    expect(planLine(r!.lines[0], cement, r!)).toMatchObject({ discountPercent: "10" });
  });
});

describe("shop order paperwork", () => {
  it("is left to the order answer", () => {
    for (const q of ["send invoice for my last order", "send the bill for my last purchase", "Send invoice for this"]) {
      expect(parseInvoiceRequest(q), q).toBeNull();
      expect(isOrderQuestion(q), q).toBe(true);
    }
  });

  it("still raises a bill for a customer named with 'my' when items are given", () => {
    expect(parseInvoiceRequest("create invoice for my client Ravi, 10 cement at 450")?.lines).toHaveLength(1);
  });
});

describe("money figures", () => {
  it("does not join a price and the next item's quantity", () => {
    const r = parseInvoiceRequest("create invoice for Ravi, cement at 450,100 bricks at 8");
    expect(r?.lines).toEqual([
      { name: "cement", price: "450" },
      { name: "bricks", quantity: "100", price: "8" },
    ]);
  });

  it("still joins grouped thousands that end a price", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, 1 Generator at 1,25,000")?.lines[0]).toMatchObject({ price: "125000" });
    expect(parseInvoiceRequest("create invoice for Ravi, 2 Pump at 12,500 each")?.lines[0]).toMatchObject({ price: "12500" });
    expect(parseInvoiceRequest("create invoice for Ravi, 2 Pump at 12,500 + GST")?.lines[0]).toMatchObject({ price: "12500" });
  });

  it("reads 'for 3 months' as a quantity, not a price", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, Rent for 3 months at 20000")?.lines).toEqual([
      { name: "Rent", quantity: "3", unit: "month", price: "20000" },
    ]);
  });
});

describe("document numbers", () => {
  it("finds a number whose prefix has a dash or starts with a digit", () => {
    expect(billingQuestion("show GT-IN/26-27/0001")).toEqual({ kind: "document", number: "GT-IN/26-27/0001", docType: "invoice" });
    expect(billingQuestion("show 2A/26-27/0001")).toMatchObject({ kind: "document", number: "2A/26-27/0001" });
    expect(billingQuestion("status of qt/26-27/0002")).toMatchObject({ docType: "quotation", number: "QT/26-27/0002" });
  });
});
