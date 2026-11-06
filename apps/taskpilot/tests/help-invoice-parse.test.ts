import { describe, expect, it } from "vitest";
import { parseInvoiceRequest, parseLine } from "@/lib/help/invoice-parse";

describe("parseInvoiceRequest", () => {
  it("reads a one-sentence invoice", () => {
    const r = parseInvoiceRequest("create invoice for Ravi Traders, 10 Cement bag at 450, 18% GST");
    expect(r).toMatchObject({
      kind: "create-invoice",
      docType: "invoice",
      customer: "Ravi Traders",
      defaultTaxRate: "18",
      lines: [{ name: "Cement bag", quantity: "10", price: "450" }],
    });
  });

  it("reads several items, each with its own details", () => {
    const r = parseInvoiceRequest(
      "please make an invoice for Sri Balaji Hardware: 10 x Cement bag @ ₹450, Steel rod 2 nos 1,200 12%, 5 kg nails rs 80 each 5% off"
    );
    expect(r?.customer).toBe("Sri Balaji Hardware");
    expect(r?.lines).toEqual([
      { name: "Cement bag", quantity: "10", price: "450" },
      { name: "Steel rod", quantity: "2", unit: "nos", price: "1200", priceGuessed: true, taxRate: "12" },
      { name: "nails", quantity: "5", unit: "kg", price: "80", discountPercent: "5" },
    ]);
  });

  it("reads a pasted block, one item per line", () => {
    const r = parseInvoiceRequest(
      "Invoice for ABC Constructions\n1. Cement bag x 20 @ 450\n2. Sand 3 tons at 1800\ngst 18% inclusive\ndue in 30 days\nPO: PO-7781"
    );
    expect(r).toMatchObject({
      docType: "invoice",
      customer: "ABC Constructions",
      defaultTaxRate: "18",
      pricesIncludeTax: true,
      dueDays: 30,
      reference: "PO-7781",
    });
    expect(r?.lines).toEqual([
      { name: "Cement bag", quantity: "20", price: "450" },
      { name: "Sand", quantity: "3", unit: "ton", price: "1800" },
    ]);
  });

  it("reads a quotation, and the customer's contact details", () => {
    const r = parseInvoiceRequest(
      "create quotation for Meena Stores phone 9876543210 email meena@example.com gstin 29ABCDE1234F1Z5, 4 hours consulting at 2000"
    );
    expect(r).toMatchObject({
      docType: "quotation",
      customer: "Meena Stores",
      customerPhone: "9876543210",
      customerEmail: "meena@example.com",
      customerGstin: "29ABCDE1234F1Z5",
      lines: [{ name: "consulting", quantity: "4", unit: "hr", price: "2000" }],
    });
  });

  it("finds the customer when the first item follows straight on", () => {
    const r = parseInvoiceRequest("make bill for Ravi Traders 10 cement bags at 450");
    expect(r?.customer).toBe("Ravi Traders");
    expect(r?.lines[0]).toMatchObject({ name: "cement bags", quantity: "10", price: "450" });
  });

  it("keeps a customer name that has digits in it", () => {
    const r = parseInvoiceRequest("create invoice for E2E Customer 1L6J Pvt Ltd, 3 Mystery part");
    expect(r?.customer).toBe("E2E Customer 1L6J Pvt Ltd");
    expect(r?.lines).toEqual([{ name: "Mystery part", quantity: "3" }]);
  });

  it("keeps an item with no figures, for the catalogue to price", () => {
    const r = parseInvoiceRequest("create invoice for Ravi Traders, Cement bag");
    expect(r?.lines).toEqual([{ name: "Cement bag" }]);
  });

  it("leaves a lone number for the plan to place", () => {
    expect(parseLine("Cement bag 10")).toEqual({ name: "Cement bag", loose: "10" });
  });

  it("ignores questions about invoices", () => {
    expect(parseInvoiceRequest("how do I create an invoice?")).toBeNull();
    expect(parseInvoiceRequest("can I create an invoice for a shop order?")).toBeNull();
    expect(parseInvoiceRequest("what is a quotation")).toBeNull();
  });

  it("does not act on the bare word", () => {
    expect(parseInvoiceRequest("create invoice")).toBeNull();
    expect(parseInvoiceRequest("invoice for Ravi")).toBeNull();
  });

  it("leaves other instructions alone", () => {
    expect(parseInvoiceRequest("create a board called Site Work")).toBeNull();
    expect(parseInvoiceRequest("add a product Cement Bag at ₹450")).toBeNull();
  });
});
