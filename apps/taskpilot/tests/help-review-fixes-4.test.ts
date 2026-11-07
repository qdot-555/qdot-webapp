import { afterEach, describe, expect, it, vi } from "vitest";
import { billingQuestion } from "@/lib/help/billing-answer";
import { planInvoice, planLine } from "@/lib/help/invoice-action";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";

afterEach(() => {
  vi.unstubAllGlobals();
});

const cement = { id: "i1", type: "product", name: "Cement", hsn: "2523", unit: "bag", taxRate: "5", sellingPrice: "400", priceIncludesTax: false };
const transport = { id: "i2", type: "service", name: "Transport charges", hsn: null, unit: null, taxRate: "18", sellingPrice: "1000", priceIncludesTax: false };

describe("questions that only mention a period or a money-like word", () => {
  it("are not read as billing figures", () => {
    for (const q of [
      "show my meetings this month",
      "what is happening this month",
      "how many leaves did I take this month",
      "my licenses expiring this month",
      "how much storage did I use this month",
      "my sales team targets this month",
      "show outstanding issues",
      "show my collections",
    ]) {
      expect(billingQuestion(q), q).toBeNull();
    }
  });

  it("still reads the figures when money is meant", () => {
    expect(billingQuestion("show sales this month")).toEqual({ kind: "summary", focus: "month" });
    expect(billingQuestion("this month sales")).toEqual({ kind: "summary", focus: "month" });
    expect(billingQuestion("how much did we sell this month")).toEqual({ kind: "summary", focus: "month" });
    expect(billingQuestion("what is the outstanding amount")).toEqual({ kind: "summary", focus: "collect" });
    expect(billingQuestion("how much is outstanding")).toEqual({ kind: "summary", focus: "collect" });
    expect(billingQuestion("show outstanding")).toEqual({ kind: "summary", focus: "collect" });
    expect(billingQuestion("payment collections this month")).toMatchObject({ focus: "received" });
    expect(billingQuestion("how much have we collected")).toMatchObject({ focus: "received" });
  });
});

describe("what one customer owes", () => {
  it("reads 'pending from' and 'due from' as that customer", () => {
    expect(billingQuestion("how much is pending from Ravi Traders")).toEqual({ kind: "customer", name: "Ravi Traders" });
    expect(billingQuestion("how much is due from Ravi Traders this month")).toEqual({ kind: "customer", name: "Ravi Traders" });
    expect(billingQuestion("amount to collect from Shop 24 Stores?")).toEqual({ kind: "customer", name: "Shop 24 Stores" });
  });

  it("keeps the whole-workspace question whole", () => {
    expect(billingQuestion("how much is pending")).toEqual({ kind: "summary", focus: "collect" });
  });
});

describe("GST direction said on its own", () => {
  it("applies to the whole bill", () => {
    for (const [q, includes] of [
      ["create invoice for Ravi, 10 cement 450, incl GST", true],
      ["create invoice for Ravi, 10 cement at 450, inclusive of GST", true],
      ["create invoice for Ravi, 10 cement at 450, gst included", true],
      ["create invoice for Ravi, 10 cement at 450, gst extra", false],
    ] as const) {
      const r = parseInvoiceRequest(q);
      expect(r?.pricesIncludeTax, q).toBe(includes);
      expect(r?.lines, q).toHaveLength(1);
    }
  });
});

describe("discounts in rupees", () => {
  it("are kept apart from percentages", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, 10 cement at 450, discount 50")).toMatchObject({ discountAmount: "50" });
    expect(parseInvoiceRequest("create invoice for Ravi, 10 cement at 450, discount 5%")).toMatchObject({ defaultDiscountPercent: "5" });
    expect(parseInvoiceRequest("create invoice for Ravi, 10 cement at 450 less ₹200")?.lines[0]).toMatchObject({ discountAmount: "200" });
  });

  it("make the plan ask instead of guessing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const plan = await planInvoice(parseInvoiceRequest("create invoice for Ravi, 10 cement at 450, discount 50")!);
    expect(plan).toMatchObject({ problem: expect.stringContaining("as a percent") });
  });
});

describe("numbers around an item's name", () => {
  it("keeps a number between words in the name", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, Cement OPC 53 grade 10 bags at 450")?.lines).toEqual([
      { name: "Cement OPC 53 grade", quantity: "10", unit: "bag", price: "450" },
    ]);
    expect(parseInvoiceRequest("create invoice for Ravi, iPhone 15 1 nos 79900")?.lines).toEqual([
      { name: "iPhone 15", quantity: "1", unit: "nos", price: "79900", priceGuessed: true },
    ]);
  });

  it("reads 'quantity x rate'", () => {
    for (const q of ["create invoice for Ravi, cement 10 x 450", "create invoice for Ravi, cement 10*450"]) {
      expect(parseInvoiceRequest(q)?.lines, q).toEqual([{ name: "cement", quantity: "10", price: "450" }]);
    }
    expect(parseInvoiceRequest("create invoice for Ravi, 10 x Cement at 450")?.lines).toEqual([
      { name: "Cement", quantity: "10", price: "450" },
    ]);
  });

  it("reads two trailing numbers as quantity then price, as a pasted table has them", () => {
    expect(parseInvoiceRequest("create invoice for Ravi\nCement\t10\t450\nSand\t5\t1800")?.lines).toEqual([
      { name: "Cement", quantity: "10", price: "450", priceGuessed: true },
      { name: "Sand", quantity: "5", price: "1800", priceGuessed: true },
    ]);
  });

  it("counts years", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, Annual maintenance 1 year 12000")?.lines).toEqual([
      { name: "Annual maintenance", quantity: "1", unit: "year", price: "12000", priceGuessed: true },
    ]);
  });
});

describe("a detail for an item already given", () => {
  it("goes on that item instead of making a new line", () => {
    const r = parseInvoiceRequest("create invoice for Ravi, 10 cement at 450, 18% GST, 10% discount on cement");
    expect(r?.lines).toEqual([{ name: "cement", quantity: "10", price: "450", discountPercent: "10" }]);
    expect(r?.defaultTaxRate).toBe("18");
  });
});

describe("a bare number on a catalogue item", () => {
  it("is a count when it is below the catalogue price", () => {
    expect(planLine({ name: "Cement", loose: "10" }, cement, {})).toMatchObject({ quantity: "10", unitPrice: "400" });
  });

  it("is asked about when it could be a price", () => {
    expect(planLine({ name: "transport charges", loose: "1500" }, transport, {})).toMatchObject({
      problem: expect.stringContaining("quantity or the price"),
    });
  });
});

describe("settings for the whole bill and the catalogue", () => {
  it("leave a catalogue item's own rate and price setting alone", () => {
    const line = planLine({ name: "Cement", quantity: "10" }, cement, { defaultTaxRate: "18", pricesIncludeTax: true });
    expect(line).toMatchObject({ taxRate: "5", priceIncludesTax: false, unitPrice: "400" });
  });

  it("still apply to prices typed and items the catalogue does not know", () => {
    expect(planLine({ name: "Cement", quantity: "10", price: "450" }, cement, { pricesIncludeTax: true })).toMatchObject({ priceIncludesTax: true });
    expect(planLine({ name: "Sand", quantity: "5", price: "1800" }, null, { defaultTaxRate: "18" })).toMatchObject({ taxRate: "18" });
    expect(planLine({ name: "Cement", quantity: "10", taxRate: "18" }, cement, { defaultTaxRate: "12" })).toMatchObject({ taxRate: "18" });
  });
});

describe("requests that are not a bill to raise", () => {
  it("leaves sharing questions to help", () => {
    expect(parseInvoiceRequest("Send invoice to Ravi Traders on WhatsApp")).toBeNull();
    expect(parseInvoiceRequest("send bill to Ravi via email")).toBeNull();
  });

  it("does not take the first item as the customer", () => {
    const r = parseInvoiceRequest("generate bill for 10 cement at 450");
    expect(r?.customer).toBe("");
    expect(r?.lines).toEqual([{ name: "cement", quantity: "10", price: "450" }]);
  });

  it("keeps names that start with a number", () => {
    expect(parseInvoiceRequest("create invoice for 24x7 Stores, 10 cement at 450")?.customer).toBe("24x7 Stores");
  });
});

describe("help search for questions that only mention a period", () => {
  it("does not open the billing dashboard article", async () => {
    const { searchHelp } = await import("@/lib/help/search");
    for (const q of ["show my meetings this month", "how many leaves did I take this month"]) {
      expect(searchHelp(q)[0]?.id, q).not.toBe("billing-dashboard");
    }
    expect(searchHelp("my licenses expiring this month")[0]?.id).toBe("wip-licenses");
    expect(searchHelp("billing dashboard sales this month")[0]?.id).toBe("billing-dashboard");
  });
});
