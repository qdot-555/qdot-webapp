import { beforeEach, describe, expect, it, vi } from "vitest";
import { amountInWords, convertAmountToInr, scaleToInrPaise } from "@/lib/billing/calc";
import { isSupportedCurrency } from "@/lib/billing/currencies";
import { clearExchangeRateCache, lookupExchangeRate } from "@/lib/billing/exchange-rate";
import { buildEInvoice, buildGstr1Register, type ExportDocument } from "@/lib/billing/gst-export";
import { sampleDocument } from "@/lib/billing/sample";
import { billingDocumentInputSchema } from "@/lib/billing/validation";
import { buildSheetModel } from "@/components/billing/templates/model";
import { formatCurrency } from "@/lib/format-currency";

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("currencies & formatting", () => {
  it("validates ISO fiat currencies", () => {
    expect(isSupportedCurrency("INR")).toBe(true);
    expect(isSupportedCurrency("usd")).toBe(true);
    expect(isSupportedCurrency("SGD")).toBe(true);
    expect(isSupportedCurrency("USDT")).toBe(false);
    expect(isSupportedCurrency("123")).toBe(false);
    expect(isSupportedCurrency("")).toBe(false);
  });

  it("formats INR in Indian grouping and foreign currencies cleanly", () => {
    expect(formatCurrency("123456.50", "INR")).toBe("₹1,23,456.50");
    expect(formatCurrency("123456.50", "USD")).toBe("$123,456.50");
    expect(formatCurrency("1000.00", "EUR")).toBe("€1,000.00");
  });

  it("writes amountInWords for INR (Indian) and foreign currencies (international)", () => {
    expect(amountInWords("120000.50", "INR")).toBe("One Lakh Twenty Thousand Rupees and Fifty Paise Only");
    expect(amountInWords("1234567.89", "USD")).toBe(
      "One Million Two Hundred Thirty Four Thousand Five Hundred Sixty Seven US Dollars and Eighty Nine Cents Only"
    );
    expect(amountInWords("1.01", "USD")).toBe("One US Dollar and One Cent Only");
    expect(amountInWords("500.00", "EUR")).toBe("Five Hundred Euros Only");
  });

  it("converts minor units to INR paise without floating-point drift", () => {
    expect(scaleToInrPaise(10000, "92.9699")).toBe(929699);
    expect(convertAmountToInr("100.00", "92.9699")).toBe("9296.99");
    expect(convertAmountToInr("100.00", "1")).toBe("100.00");
  });
});

describe("Frankfurter v2 exchange rate lookup", () => {
  beforeEach(() => clearExchangeRateCache());

  it("returns 1 without network call for INR", async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const res = await lookupExchangeRate("INR", "2026-11-29", f);
    expect(res).toMatchObject({ currency: "INR", quote: "INR", rate: "1", source: "fixed" });
    expect(f).not.toHaveBeenCalled();
  });

  it("queries FBIL provider first for RBI/FBIL currencies and caches result", async () => {
    const f = reply(200, { date: "2026-11-20", base: "USD", quote: "INR", rate: 92.9699 });
    const a = await lookupExchangeRate("usd", "2026-11-29", f);
    const b = await lookupExchangeRate("USD", "2026-11-29", f);
    expect(a).toEqual({
      currency: "USD",
      base: "USD",
      quote: "INR",
      rate: "92.9699",
      date: "2026-11-20",
      source: "fbil",
    });
    expect(b).toEqual(a);
    expect(f).toHaveBeenCalledTimes(1);
    expect(vi.mocked(f).mock.calls[0][0]).toBe(
      "https://api.frankfurter.dev/v2/providers/fbil/rate/USD/INR?date=2026-11-29"
    );
  });

  it("queries general Frankfurter v2 endpoint for non-FBIL currencies", async () => {
    const f = reply(200, { date: "2026-11-28", base: "SGD", quote: "INR", rate: 71.779 });
    const res = await lookupExchangeRate("SGD", "2026-11-29", f);
    expect(res).toEqual({
      currency: "SGD",
      base: "SGD",
      quote: "INR",
      rate: "71.779",
      date: "2026-11-28",
      source: "frankfurter",
    });
    expect(vi.mocked(f).mock.calls[0][0]).toBe(
      "https://api.frankfurter.dev/v2/rate/SGD/INR?date=2026-11-29"
    );
  });

  it("falls back to general Frankfurter v2 when FBIL returns 422", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 422, message: "No FBIL rate" }), { status: 422 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ date: "2015-01-05", base: "USD", quote: "INR", rate: 63.25 }), { status: 200 })
      ) as unknown as typeof fetch;

    const res = await lookupExchangeRate("USD", "2015-01-05", f);
    expect(res).toMatchObject({ rate: "63.25", source: "frankfurter", date: "2015-01-05" });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("throws when upstream returns 503 or invalid payload", async () => {
    await expect(lookupExchangeRate("USD", "2026-11-29", reply(503, {}))).rejects.toThrow("503");
    await expect(lookupExchangeRate("USD", "2026-11-29", reply(200, { rate: 0 }))).rejects.toThrow(
      /unreadable/
    );
  });
});

describe("document validation with currency", () => {
  const baseInput = {
    customerId: "00000000-0000-4000-8000-0000000000c1",
    issueDate: "2026-11-29",
    placeOfSupply: "96",
    supplyType: "export_igst" as const,
    lines: [
      {
        name: "Consulting",
        quantity: "1",
        unitPrice: "1000.00",
        priceIncludesTax: false,
        discountPercent: "0",
        taxRate: "18",
        customFields: {},
      },
    ],
    customFields: {},
  };

  it("defaults currency to INR and exchangeRate to 1", () => {
    const parsed = billingDocumentInputSchema.parse(baseInput);
    expect(parsed.currency).toBe("INR");
    expect(parsed.exchangeRate).toBe("1");
  });

  it("accepts foreign currency with up to 6 decimal places", () => {
    const parsed = billingDocumentInputSchema.parse({
      ...baseInput,
      currency: "usd",
      exchangeRate: "92.9699",
    });
    expect(parsed.currency).toBe("USD");
    expect(parsed.exchangeRate).toBe("92.9699");
  });

  it("rejects zero or malformed exchange rates", () => {
    expect(
      billingDocumentInputSchema.safeParse({ ...baseInput, currency: "USD", exchangeRate: "0" }).success
    ).toBe(false);
    expect(
      billingDocumentInputSchema.safeParse({ ...baseInput, currency: "USD", exchangeRate: "92.1234567" }).success
    ).toBe(false);
    expect(
      billingDocumentInputSchema.safeParse({ ...baseInput, currency: "XYZ1", exchangeRate: "90" }).success
    ).toBe(false);
  });
});

describe("GST exports & print sheet for foreign-currency invoices", () => {
  const usdExportDoc: ExportDocument = {
    id: "00000000-0000-4000-8000-0000000000d1",
    docType: "invoice",
    status: "active",
    number: "INV/26-27/0010",
    fy: "2026-27",
    sequence: 10,
    prefixId: null,
    suffixId: null,
    issueDate: "2026-11-29",
    customer: {
      name: "Acme Global Inc",
      address: "100 Market St, San Francisco, CA",
      stateCode: "96",
    },
    seller: {
      name: "Taskpilot India Pvt Ltd",
      gstin: "29AABCT1234F1Z5",
      stateCode: "29",
      address: "12 MG Road, Bengaluru, Karnataka 560001",
      bank: {
        accountName: "Taskpilot",
        accountNumber: "123456",
        ifsc: "SBIN0000813",
        bankName: "SBI",
        branch: "MG Road",
        upiId: "taskpilot@sbi",
      },
    },
    placeOfSupply: "96",
    isInterstate: true,
    supplyType: "export_igst",
    currency: "USD",
    exchangeRate: "90",
    total: "1180.00",
    roundOff: "0.00",
    taxableTotal: "1000.00",
    cgstTotal: "0.00",
    sgstTotal: "0.00",
    igstTotal: "180.00",
    cessTotal: "0.00",
    amountPaid: "500.00",
    notes: null,
    shipTo: null,
    transport: null,
    charges: [],
    expenses: [],
    lines: [
      {
        name: "Software License",
        description: null,
        hsn: "998314",
        unit: "NOS",
        quantity: "1",
        unitPrice: "1000.00",
        priceIncludesTax: false,
        discountAmount: "0.00",
        taxRate: "18",
        cessRate: "0",
        taxableValue: "1000.00",
        cgst: "0.00",
        sgst: "0.00",
        igst: "180.00",
        cess: "0.00",
        total: "1180.00",
      },
    ],
    adjusts: null,
  };

  it("converts USD invoice amounts to INR in GSTR-1 and e-Invoice exports", () => {
    const { register, issues: gstrIssues } = buildGstr1Register([usdExportDoc], {
      gstin: "29AABCT1234F1Z5",
      fp: "112026",
      single: true,
    });
    expect(register.entries[0].value).toBe(10620000); // ₹106,200.00 in paise
    expect(register.entries[0].buckets[0].taxable).toBe(9000000); // ₹90,000.00
    expect(register.entries[0].buckets[0].igst).toBe(1620000); // ₹16,200.00
    expect(gstrIssues.some((i) => i.level === "info" && i.message.includes("converted to INR at 1 USD = ₹90"))).toBe(
      true
    );

    const { data: einv, issues: einvIssues } = buildEInvoice(usdExportDoc);
    expect(einv.ValDtls.AssVal).toBe(90000);
    expect(einv.ValDtls.IgstVal).toBe(16200);
    expect(einv.ValDtls.TotInvVal).toBe(106200);
    expect(einv.PayDtls?.PaidAmt).toBe(45000);
    expect(einv.PayDtls?.PaymtDue).toBe(61200);
    expect(einvIssues.some((i) => i.level === "info" && i.message.includes("converted to INR"))).toBe(true);
  });

  it("renders foreign currency totals, INR equivalent, and omits UPI QR on print sheets", () => {
    const base = sampleDocument();
    const usdDoc = {
      ...base,
      currency: "USD",
      exchangeRate: "90",
      supplyType: "export_igst" as const,
      placeOfSupply: "96",
      isInterstate: true,
      total: "1180.00",
      taxableTotal: "1000.00",
      igstTotal: "180.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      seller: {
        ...base.seller,
        bank: {
          accountName: "Seller",
          accountNumber: "12345",
          ifsc: "SBIN0000813",
          bankName: "SBI",
          branch: "Main",
          upiId: "seller@sbi",
        },
      },
    };
    const sheet = buildSheetModel(usdDoc, usdDoc.template);
    expect(sheet.amountInWords).toBe("One Thousand One Hundred Eighty US Dollars Only");
    expect(sheet.meta).toContainEqual({ label: "Currency", value: "USD (1 USD = ₹90)" });
    expect(sheet.totals).toContainEqual({ label: "Total", value: "$1,180.00", emphasis: "total" });
    expect(sheet.totals).toContainEqual({ label: "INR equivalent", value: "₹1,06,200.00" });
    expect(sheet.bank?.upi).toBeNull();
  });
});
