import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrintableDocument } from "@/components/billing/PrintableDocument";
import { buildSheetModel } from "@/components/billing/templates/model";
import { computeDocument } from "@/lib/billing/calc";
import type { CompanyContext } from "@/lib/billing/company";
import { inputFromDocument } from "@/lib/billing/document-input";
import { buildEInvoice, buildGstr1Register, type ExportDocument } from "@/lib/billing/gst-export";
import { prepare } from "@/lib/billing/prepare";
import { sampleDocument } from "@/lib/billing/sample";
import { DEFAULT_BILLING_SETTINGS } from "@/lib/billing/settings";
import { classicTemplate } from "@/lib/billing/templates";
import { billingDocumentInputSchema } from "@/lib/billing/validation";

const seller = { name: "Acme Legal LLP", gstin: "29AABCS1429B1ZB", stateCode: "29" };

const company: CompanyContext = {
  profile: null,
  orgName: "Acme Legal LLP",
  registrations: [
    { id: null, gstin: seller.gstin, stateCode: "29", label: seller.gstin, eInvoiceApplicable: false },
  ],
  gstStatus: "registered",
  reverseChargeAllowed: true,
} as unknown as CompanyContext;

function invoiceInput(overrides: Record<string, unknown> = {}) {
  return billingDocumentInputSchema.parse({
    customerId: "6b7a1f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    issueDate: "2026-11-20",
    placeOfSupply: "29",
    supplyType: "tax_invoice",
    lines: [
      {
        name: "Company incorporation fee",
        hsn: "998212",
        quantity: "1",
        unitPrice: "10000",
        priceIncludesTax: false,
        discountPercent: "0",
        taxRate: "18",
      },
    ],
    ...overrides,
  });
}

describe("computeDocument with non-GST expenses", () => {
  it("excludes expenses from taxable value and GST, and adds them to the final total", () => {
    const { expenses, totals } = computeDocument(
      [
        {
          quantity: "1",
          unitPrice: "10000",
          priceIncludesTax: false,
          discountPercent: "0",
          taxRate: "18",
        },
      ],
      {
        interstate: false,
        roundOff: false,
        expenses: [
          { name: "MCA filing fee", amount: "2000" },
          { name: "Stamp duty", amount: "500.50" },
        ],
      }
    );

    expect(expenses).toEqual([
      { name: "MCA filing fee", amount: "2000.00" },
      { name: "Stamp duty", amount: "500.50" },
    ]);
    expect(totals).toMatchObject({
      subtotal: "10000.00",
      taxableTotal: "10000.00",
      cgstTotal: "900.00",
      sgstTotal: "900.00",
      igstTotal: "0.00",
      taxTotal: "1800.00",
      expensesTotal: "2500.50",
      roundOff: "0.00",
      total: "14300.50",
    });
  });

  it("does not allocate extraDiscount onto expenses and rounds the grand total cleanly", () => {
    const { totals } = computeDocument(
      [
        {
          quantity: "1",
          unitPrice: "1000",
          priceIncludesTax: false,
          discountPercent: "0",
          taxRate: "18",
        },
      ],
      {
        interstate: true,
        roundOff: true,
        extraDiscount: "100",
        expenses: [{ name: "Govt fee", amount: "150.40" }],
      }
    );

    // 900 taxable + 162 IGST = 1062 supply; + 150.40 expense = 1212.40 -> rounded to 1212.00
    expect(totals).toMatchObject({
      taxableTotal: "900.00",
      igstTotal: "162.00",
      taxTotal: "162.00",
      expensesTotal: "150.40",
      roundOff: "-0.40",
      total: "1212.00",
    });
  });

  it("handles reverse charge invoices with non-GST expenses", () => {
    const { totals } = computeDocument(
      [
        {
          quantity: "1",
          unitPrice: "10000",
          priceIncludesTax: false,
          discountPercent: "0",
          taxRate: "18",
        },
      ],
      {
        interstate: false,
        roundOff: false,
        reverseCharge: true,
        expenses: [{ name: "Court fee", amount: "500" }],
      }
    );

    // Buyer pays GST directly under RCM; total payable to seller is taxable + non-GST expenses.
    expect(totals).toMatchObject({
      taxableTotal: "10000.00",
      taxTotal: "1800.00",
      expensesTotal: "500.00",
      total: "10500.00",
    });
  });
});

describe("validation and prepare for non-GST expenses", () => {
  it("rejects zero or negative expense amounts and empty names", () => {
    expect(
      billingDocumentInputSchema.safeParse({
        ...invoiceInput(),
        expenses: [{ name: "Fee", amount: "0" }],
      }).success
    ).toBe(false);

    expect(
      billingDocumentInputSchema.safeParse({
        ...invoiceInput(),
        expenses: [{ name: " ", amount: "100" }],
      }).success
    ).toBe(false);
  });

  it("prepares invoices with non-GST expenses and rejects expenses on non-invoice documents", () => {
    const parsed = invoiceInput({ expenses: [{ name: "Registration fee", amount: "1500" }] });
    const { values } = prepare({
      docType: "invoice",
      input: parsed,
      settings: DEFAULT_BILLING_SETTINGS,
      customer: { name: "Client Co" },
      seller,
      roundOff: false,
      issued: true,
      issuingNow: true,
      company,
      registration: company.registrations[0],
    });

    expect(values.taxableTotal).toBe("10000.00");
    expect(values.taxTotal).toBe("1800.00");
    expect(values.expenses).toEqual([{ name: "Registration fee", amount: "1500.00" }]);
    expect(values.total).toBe("13300.00");

    expect(() =>
      prepare({
        docType: "quotation",
        input: parsed,
        settings: DEFAULT_BILLING_SETTINGS,
        customer: { name: "Client Co" },
        seller,
        roundOff: false,
        issued: true,
        issuingNow: true,
        company,
        registration: company.registrations[0],
      })
    ).toThrow(/Only invoices/i);
  });

  it("preserves expenses on inputFromDocument for invoices only", () => {
    const doc = sampleDocument();
    doc.expenses = [{ name: "Govt fee", amount: "750.00" }];
    expect(inputFromDocument(doc).expenses).toEqual([{ name: "Govt fee", amount: "750.00" }]);
    expect(inputFromDocument({ ...doc, docType: "quotation" }).expenses).toEqual([]);
  });
});

describe("printed invoice and GST exports with non-GST expenses", () => {
  it("shows non-GST expenses after tax and before total in the print model and HTML", () => {
    const doc = sampleDocument();
    const { totals, expenses } = computeDocument(
      doc.lines.map((l) => ({
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        priceIncludesTax: l.priceIncludesTax,
        discountPercent: l.discountPercent,
        taxRate: l.taxRate,
        cessRate: l.cessRate,
      })),
      {
        interstate: false,
        roundOff: false,
        expenses: [{ name: "MCA filing fee", amount: "1200" }],
      }
    );
    const withExpense = {
      ...doc,
      ...totals,
      expenses,
    };

    const model = buildSheetModel(withExpense, classicTemplate());
    const labels = model.totals.map((r) => r.label);
    const sgstIndex = labels.indexOf("SGST");
    const expenseIndex = labels.indexOf("MCA filing fee (non-GST)");
    const totalIndex = labels.indexOf("Total");

    expect(expenseIndex).toBeGreaterThan(sgstIndex);
    expect(totalIndex).toBeGreaterThan(expenseIndex);
    expect(model.totals.at(expenseIndex)?.value).toBe("1,200.00");

    const html = renderToStaticMarkup(createElement(PrintableDocument, { doc: withExpense, copy: "original" }));
    expect(html).toContain("MCA filing fee (non-GST)");
    expect(html).toContain("1,200.00");
  });

  it("keeps GST taxable value excluding expenses in GSTR-1 and sets OthChrg in e-Invoice", () => {
    const exportDoc: ExportDocument = {
      id: "11111111-2222-3333-4444-555555555555",
      docType: "invoice",
      status: "active",
      number: "INV/26-27/0010",
      fy: "2026-27",
      sequence: 10,
      prefixId: "INV",
      suffixId: null,
      issueDate: "2026-11-20",
      customer: {
        name: "Buyer Pvt Ltd",
        gstin: "27AABCU9603R1ZM",
        address: "123 Business Park, Mumbai, Maharashtra 400069",
        stateCode: "27",
      },
      seller: {
        name: "Acme Legal LLP",
        gstin: "29AABCS1429B1ZB",
        address: "456 Tech Park, Bengaluru, Karnataka 560038",
        stateCode: "29",
      },
      placeOfSupply: "27",
      isInterstate: true,
      supplyType: "tax_invoice",
      taxableTotal: "10000.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      igstTotal: "1800.00",
      cessTotal: "0.00",
      roundOff: "0.00",
      total: "13800.00",
      amountPaid: "0.00",
      notes: null,
      shipTo: null,
      transport: null,
      charges: [],
      expenses: [{ name: "Stamp duty", amount: "2000.00" }],
      lines: [
        {
          name: "Legal advisory",
          description: null,
          hsn: "998212",
          unit: "OTH",
          quantity: "1.000",
          unitPrice: "10000.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "18",
          cessRate: "0",
          taxableValue: "10000.00",
          cgst: "0.00",
          sgst: "0.00",
          igst: "1800.00",
          cess: "0.00",
          total: "11800.00",
        },
      ],
      adjusts: null,
    };

    const { data } = buildEInvoice(exportDoc);
    expect(data.ValDtls.AssVal).toBe(10000);
    expect(data.ValDtls.IgstVal).toBe(1800);
    expect(data.ValDtls.OthChrg).toBe(2000);
    expect(data.ValDtls.TotInvVal).toBe(13800);

    const { register } = buildGstr1Register([exportDoc], { gstin: "29AABCS1429B1ZB", fp: "112026" });
    expect(register.entries[0].buckets[0]).toMatchObject({
      rate: 18,
      taxable: 1000000,
      igst: 180000,
    });
    expect(register.entries[0].value).toBe(1380000);
  });
});
