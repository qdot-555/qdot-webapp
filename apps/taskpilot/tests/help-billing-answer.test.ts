import { describe, expect, it } from "vitest";
import { billingQuestion, summaryAnswer } from "@/lib/help/billing-answer";
import { matchCustomer, matchItem, planLine } from "@/lib/help/invoice-action";
import { HELP_TOPICS } from "@/lib/help/registry";
import { isProblem } from "@/lib/help/run-action";

describe("billingQuestion", () => {
  it("reads the dashboard questions people ask", () => {
    expect(billingQuestion("how much is to collect?")).toEqual({ kind: "summary", focus: "collect" });
    expect(billingQuestion("what are my sales this year")).toEqual({ kind: "summary", focus: "sales" });
    expect(billingQuestion("how much did we receive... total received this year")).toMatchObject({ focus: "received" });
    expect(billingQuestion("how much is overdue")).toEqual({ kind: "summary", focus: "overdue" });
    expect(billingQuestion("show billing summary")).toEqual({ kind: "summary", focus: "all" });
    expect(billingQuestion("how many open quotations")).toEqual({ kind: "summary", focus: "quotations" });
  });

  it("finds a document by its number", () => {
    expect(billingQuestion("show INV/26-27/0004")).toEqual({ kind: "document", number: "INV/26-27/0004", docType: "invoice" });
    expect(billingQuestion("status of qt/26-27/0002")).toMatchObject({ docType: "quotation", number: "QT/26-27/0002" });
    expect(billingQuestion("CN/26-27/0001")).toMatchObject({ docType: "credit_note" });
  });

  it("reads what one customer owes, and who owes", () => {
    expect(billingQuestion("how much does Ravi Traders owe?")).toEqual({ kind: "customer", name: "Ravi Traders" });
    expect(billingQuestion("outstanding of ABC Constructions")).toEqual({ kind: "customer", name: "ABC Constructions" });
    expect(billingQuestion("who owes me money")).toEqual({ kind: "unpaid", overdueOnly: false });
    expect(billingQuestion("list overdue invoices")).toEqual({ kind: "unpaid", overdueOnly: true });
  });

  it("leaves how-to questions and other talk to the help index", () => {
    expect(billingQuestion("how do I record a payment?")).toBeNull();
    expect(billingQuestion("why is IGST charged?")).toBeNull();
    expect(billingQuestion("create a board for the sales team")).toBeNull();
    expect(billingQuestion("hi")).toBeNull();
    for (const topic of HELP_TOPICS) {
      const q = billingQuestion(topic.question);
      // A written question may be about figures only if it names a number.
      if (q) expect(q.kind, topic.question).toBe("summary");
    }
  });

  it("leaves shop-order questions to the order answers", () => {
    expect(billingQuestion("show my late orders")).toBeNull();
    expect(billingQuestion("how many days late is my order")).toBeNull();
    expect(billingQuestion("my orders this month")).toBeNull();
    expect(billingQuestion("when will my delivery come")).toBeNull();
    // A billing word keeps it a billing question.
    expect(billingQuestion("show overdue invoices for my orders")).toMatchObject({ kind: "unpaid" });
    expect(billingQuestion("show sales from shop orders this month")).toMatchObject({ kind: "summary" });
  });
});

describe("summaryAnswer", () => {
  const data = {
    ok: true,
    fy: "2026-27",
    summary: {
      salesFy: "6136",
      salesMonth: "1180",
      taxFy: "900",
      invoicesFy: 3,
      outstanding: "2236",
      overdue: "0",
      overdueCount: 0,
      receivedFy: "3900",
      openQuotations: 1,
      openQuotationValue: "1180",
    },
  };

  it("puts the figure asked for first, and shows the rest", () => {
    const answer = summaryAnswer("collect", data);
    expect(answer.title).toBe("Billing figures · FY 2026-27");
    expect(answer.rows[0]).toEqual({ label: "To collect", value: "₹2,236.00" });
    expect(answer.rows).toHaveLength(8);
    expect(answer.href).toContain("status=unpaid");
  });
});

const items = [
  { id: "i1", type: "product", name: "Cement bag", hsn: "2523", unit: "bag", taxRate: "18", sellingPrice: "450", priceIncludesTax: false },
  { id: "i2", type: "product", name: "Steel rod 12mm", hsn: "7214", unit: "nos", taxRate: "18", sellingPrice: "1200", priceIncludesTax: true },
  { id: "i3", type: "product", name: "Steel rod 8mm", hsn: "7214", unit: "nos", taxRate: "18", sellingPrice: "900", priceIncludesTax: false },
  { id: "i4", type: "service", name: "Installation", hsn: null, unit: null, taxRate: "18", sellingPrice: null, priceIncludesTax: false },
];

describe("matching", () => {
  it("matches an item by name, plural or part of it, and refuses to pick between two", () => {
    expect(matchItem(items, "cement bags")).toMatchObject({ id: "i1" });
    expect(matchItem(items, "Steel rod 12mm")).toMatchObject({ id: "i2" });
    expect(matchItem(items, "steel rod")).toHaveLength(2);
    expect(matchItem(items, "sand")).toEqual([]);
  });

  it("matches whole words only, so a pencil is never billed as a pen", () => {
    const pens = [{ ...items[0], id: "p1", name: "Pen" }];
    expect(matchItem(pens, "pencil")).toEqual([]);
    expect(matchItem(pens, "blue pens")).toMatchObject({ id: "p1" });
    expect(matchItem(items, "rod")).toHaveLength(2);
    expect(matchItem(items, "install")).toEqual([]);
  });

  it("matches a customer by company, name, phone or GSTIN", () => {
    const customers = [
      { id: "c1", customerName: "Ravi Kumar", companyName: "Ravi Traders", phoneNumber: "9876543210", gstin: null },
      { id: "c2", customerName: "Meena", companyName: null, phoneNumber: "9000000001", gstin: "29ABCDE1234F1Z5" },
      { id: "c3", customerName: "Old Ravi", companyName: null, phoneNumber: "9000000002", gstin: null, removedAt: "2026-01-01" },
    ];
    expect(matchCustomer(customers, { name: "ravi traders" })).toMatchObject({ id: "c1" });
    expect(matchCustomer(customers, { name: "Ravi" })).toMatchObject({ id: "c1" });
    expect(matchCustomer(customers, { name: "", phone: "9000000001" })).toMatchObject({ id: "c2" });
    expect(matchCustomer(customers, { name: "x", gstin: "29abcde1234f1z5" })).toMatchObject({ id: "c2" });
    expect(matchCustomer(customers, { name: "Suresh" })).toEqual([]);
  });
});

describe("planLine", () => {
  it("takes what was said first, then the catalogue", () => {
    expect(planLine({ name: "Cement bag", quantity: "10" }, items[0], {})).toEqual({
      itemId: "i1",
      name: "Cement bag",
      hsn: "2523",
      unit: "bag",
      quantity: "10",
      unitPrice: "450",
      priceIncludesTax: false,
      discountPercent: "0",
      taxRate: "18",
      cessRate: "0",
    });
    const said = planLine({ name: "cement", quantity: "2", price: "500", taxRate: "5" }, items[0], {});
    expect(said).toMatchObject({ unitPrice: "500", taxRate: "5", name: "Cement bag" });
  });

  it("keeps the catalogue's tax-inclusive price only when the price came from it", () => {
    expect(planLine({ name: "Steel rod 12mm" }, items[1], {})).toMatchObject({ priceIncludesTax: true, quantity: "1" });
    expect(planLine({ name: "Steel rod 12mm", price: "1000" }, items[1], {})).toMatchObject({ priceIncludesTax: false });
    expect(planLine({ name: "Steel rod 12mm", price: "1000" }, items[1], { pricesIncludeTax: true })).toMatchObject({
      priceIncludesTax: true,
    });
  });

  it("reads a lone number as the quantity when the catalogue has the price", () => {
    expect(planLine({ name: "Cement bag", loose: "10" }, items[0], {})).toMatchObject({ quantity: "10", unitPrice: "450" });
    expect(planLine({ name: "Sand", loose: "1800" }, null, {})).toMatchObject({ quantity: "1", unitPrice: "1800", taxRate: "0" });
  });

  it("asks rather than guesses", () => {
    const noPrice = planLine({ name: "Installation" }, items[3], {});
    expect(isProblem(noPrice) && noPrice.problem).toMatch(/price of Installation/);
    const badRate = planLine({ name: "Sand", price: "10", taxRate: "13" }, null, {});
    expect(isProblem(badRate) && badRate.problem).toMatch(/13% is not one of the GST rates/);
  });
});
