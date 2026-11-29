import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrintableDocument } from "@/components/billing/PrintableDocument";
import {
  CHALLAN_TYPES,
  CHALLAN_TYPE_INFO,
  challanStatusWithout,
  defaultReturnBy,
  isReturnOverdue,
} from "@/lib/billing/challan";
import type { CompanyContext } from "@/lib/billing/company";
import { buildGstr1Register, type ExportDocument } from "@/lib/billing/gst-export";
import { seriesFor, seriesNumber } from "@/lib/billing/numbering";
import { challanProblem, prepare } from "@/lib/billing/prepare";
import { DEFAULT_BILLING_SETTINGS, readBillingSettings } from "@/lib/billing/settings";
import { sampleDocument } from "@/lib/billing/sample";
import { billingDocumentInputSchema } from "@/lib/billing/validation";
import type { BillingDocument } from "@/lib/billing/types";
import { buildSheetModel } from "@/components/billing/templates/model";
import { BASE_TEMPLATE_IDS, classicTemplate, defaultTemplateOptions } from "@/lib/billing/templates";

const seller = { name: "Acme Traders", gstin: "29AABCS1429B1ZB", stateCode: "29" };

const company: CompanyContext = {
  profile: null,
  orgName: "Acme Traders",
  registrations: [
    { id: null, gstin: seller.gstin, stateCode: "29", label: seller.gstin, eInvoiceApplicable: true },
  ],
  gstStatus: "registered",
  reverseChargeAllowed: false,
} as unknown as CompanyContext;

function input(overrides: Record<string, unknown> = {}) {
  return billingDocumentInputSchema.parse({
    customerId: "6b7a1f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    issueDate: "2026-11-20",
    placeOfSupply: "29",
    challanType: "job_work",
    returnable: true,
    dueDate: "2027-11-20",
    supplyType: "bill_of_supply",
    lines: [
      {
        name: "Steel sheet",
        hsn: "7208",
        quantity: "10",
        unitPrice: "1000",
        priceIncludesTax: false,
        discountPercent: "0",
        taxRate: "18",
      },
    ],
    ...overrides,
  });
}

function prepareChallan(overrides: Record<string, unknown> = {}, extra: Partial<Parameters<typeof prepare>[0]> = {}) {
  return prepare({
    docType: "delivery_challan",
    input: input(overrides),
    settings: DEFAULT_BILLING_SETTINGS,
    customer: { name: "Ravi Job Works" },
    seller,
    roundOff: false,
    issued: true,
    issuingNow: true,
    company,
    registration: company.registrations[0],
    ...extra,
  });
}

describe("challan purposes", () => {
  it("map to the GSTR-1 Table 13 challan codes", () => {
    expect(CHALLAN_TYPE_INFO.job_work.nature).toBe(9);
    expect(CHALLAN_TYPE_INFO.supply_on_approval.nature).toBe(10);
    expect(CHALLAN_TYPE_INFO.liquid_gas.nature).toBe(11);
    for (const t of CHALLAN_TYPES.filter((t) => !["job_work", "supply_on_approval", "liquid_gas"].includes(t))) {
      expect(CHALLAN_TYPE_INFO[t].nature).toBe(12);
    }
  });

  it("suggest the legal return-by date: a year for job work, six months on approval, none otherwise", () => {
    expect(defaultReturnBy("job_work", "2026-11-20")).toBe("2027-11-20");
    expect(defaultReturnBy("supply_on_approval", "2026-11-20")).toBe("2027-05-19");
    expect(defaultReturnBy("own_use", "2026-11-20")).toBe("");
  });

  it("count a return as overdue only while returnable goods are still out", () => {
    const doc = { status: "delivered", returnable: true, dueDate: "2026-11-01" };
    expect(isReturnOverdue(doc, "2026-11-20")).toBe(true);
    expect(isReturnOverdue({ ...doc, status: "returned" }, "2026-11-20")).toBe(false);
    expect(isReturnOverdue({ ...doc, returnable: false }, "2026-11-20")).toBe(false);
    expect(isReturnOverdue(doc, "2026-10-01")).toBe(false);
  });

  it("go back to delivered, not open, once they had been delivered", () => {
    expect(challanStatusWithout({ deliveredOn: "2026-11-21", receivedBy: null, returnedOn: null, returnNote: null })).toBe("delivered");
    expect(challanStatusWithout({ deliveredOn: null, receivedBy: null, returnedOn: null, returnNote: null })).toBe("open");
  });
});

describe("challanProblem", () => {
  const base = { challanType: "job_work" as const, customerId: "c1", shipTo: null, supplyType: "bill_of_supply" as const };

  it("needs a purpose, and only shows GST or not", () => {
    expect(challanProblem({ ...base, challanType: null })).toMatch(/purpose/);
    expect(challanProblem({ ...base, supplyType: "export_lut" })).toMatch(/export or reverse charge/);
    expect(challanProblem(base)).toBeNull();
  });

  it("lets goods go to the business itself only for purposes that allow it, with a destination", () => {
    expect(challanProblem({ ...base, customerId: null })).toMatch(/Pick the consignee/);
    expect(challanProblem({ ...base, challanType: "exhibition", customerId: null })).toMatch(/Ship to/);
    expect(
      challanProblem({
        ...base,
        challanType: "exhibition",
        customerId: null,
        shipTo: { name: "Auto Expo, Hall 3", address: "Pragati Maidan, New Delhi" },
      })
    ).toBeNull();
  });
});

describe("prepare on a delivery challan", () => {
  it("keeps the line's tax rate without charging it when the movement is not a supply", () => {
    const { lines, values } = prepareChallan();
    expect(values.taxTotal).toBe("0.00");
    expect(values.total).toBe("10000.00");
    expect(lines[0].taxRate).toBe("18");
    expect(values).toMatchObject({ challanType: "job_work", returnable: true, supplyType: "bill_of_supply" });
  });

  it("charges GST when the challan is for a supply", () => {
    const { values } = prepareChallan({ challanType: "supply_on_approval", supplyType: "tax_invoice" });
    expect(values.taxTotal).toBe("1800.00");
    expect(values.cgstTotal).toBe("900.00");
  });

  it("is not stopped by e-invoicing, which applies to invoices only", () => {
    expect(() => prepareChallan()).not.toThrow();
    expect(() =>
      prepare({ ...(prepareArgs("invoice")), input: input({ challanType: null, supplyType: "tax_invoice" }) })
    ).toThrow(/e-invoic/i);
  });

  it("keeps the purpose it was issued with", () => {
    const { values } = prepareChallan(
      { challanType: "own_use" },
      { kept: { isInterstate: false, supplyType: "bill_of_supply", customFields: [], lineFields: [[]], challanType: "job_work" } }
    );
    expect(values.challanType).toBe("job_work");
  });

  it("leaves every other document type without a challan type", () => {
    const { values } = prepare({ ...prepareArgs("quotation"), input: input({ supplyType: "tax_invoice" }) });
    expect(values.challanType).toBeNull();
    expect(values.returnable).toBe(false);
  });
});

function prepareArgs(docType: "invoice" | "quotation"): Parameters<typeof prepare>[0] {
  return {
    docType,
    input: input(),
    settings: DEFAULT_BILLING_SETTINGS,
    customer: { name: "Ravi Job Works" },
    seller,
    roundOff: false,
    issued: true,
    issuingNow: true,
    company,
    registration: company.registrations[0],
  };
}

describe("challan numbering", () => {
  it("has its own DC series per GSTIN, also for settings saved before challans existed", () => {
    const settings = readBillingSettings({ billing: { prefixes: { invoice: [] } } });
    const series = seriesFor("delivery_challan", settings);
    expect(series.prefix).toBe("DC");
    expect(seriesNumber(series.prefix, "2026-27", 7)).toBe("DC/26-27/0007");
  });
});

function exportDoc(overrides: Partial<ExportDocument>): ExportDocument {
  return {
    id: "d1",
    docType: "delivery_challan",
    status: "open",
    number: "DC/26-27/0001",
    fy: "2026-27",
    sequence: 1,
    prefixId: "px_delivery_challan",
    suffixId: null,
    issueDate: "2026-11-20",
    customer: { name: "Ravi Job Works", gstin: "29AAACR5055K1Z5", stateCode: "29" },
    seller,
    placeOfSupply: "29",
    isInterstate: false,
    supplyType: "bill_of_supply",
    total: "10000.00",
    roundOff: "0.00",
    taxableTotal: "10000.00",
    cgstTotal: "0.00",
    sgstTotal: "0.00",
    igstTotal: "0.00",
    cessTotal: "0.00",
    amountPaid: "0.00",
    notes: null,
    shipTo: null,
    transport: null,
    charges: [],
    lines: [],
    adjusts: null,
    challanType: "job_work",
    ...overrides,
  };
}

describe("GSTR-1 and delivery challans", () => {
  it("counts challans under Documents issued by purpose, and nowhere else", () => {
    const { register } = buildGstr1Register(
      [
        exportDoc({}),
        exportDoc({ id: "d2", number: "DC/26-27/0002", sequence: 2, status: "cancelled" }),
        exportDoc({ id: "d3", number: "DC/26-27/0003", sequence: 3, challanType: "supply_on_approval" }),
      ],
      { gstin: seller.gstin, fp: "112026" }
    );
    expect(register.entries).toEqual([]);
    expect(register.b2cs).toEqual([]);
    expect(register.docIssue).toEqual([
      { nature: 9, from: "DC/26-27/0001", to: "DC/26-27/0002", total: 2, cancelled: 1 },
      { nature: 10, from: "DC/26-27/0003", to: "DC/26-27/0003", total: 1, cancelled: 0 },
    ]);
  });

  it("refuses a challan downloaded on its own as a GSTR-1 file", () => {
    expect(() => buildGstr1Register([exportDoc({})], { gstin: seller.gstin, fp: "112026", single: true })).toThrow(
      /delivery challan/
    );
  });
});

describe("a printed delivery challan", () => {
  const challan: BillingDocument = {
    ...sampleDocument(),
    docType: "delivery_challan",
    status: "open",
    number: "DC/26-27/0001",
    challanType: "job_work",
    returnable: true,
    dueDate: "2027-11-20",
    transport: {
      ewayBillNumber: null,
      ewayBillDate: null,
      vehicleNumber: "KA01AB1234",
      transporterName: null,
      transporterId: null,
      distanceKm: null,
      mode: "road",
      transportDocNumber: "LR-778",
      transportDocDate: "2026-11-20",
    },
    delivery: { deliveredOn: null, receivedBy: null, returnedOn: null, returnNote: null },
  };

  it("is titled and labelled as Rule 55 asks", () => {
    const m = buildSheetModel(challan, classicTemplate(), "transport");
    expect(m.title).toBe("Delivery challan");
    expect(m.copyLabel).toBe("DUPLICATE FOR TRANSPORTER");
    expect(m.billTo.heading).toBe("Consignee");
    expect(m.declaration).toMatch(/job work under Section 143/);
    expect(m.notice).toMatch(/Returnable goods, to be returned by/);
    expect(m.receiverSignature).toBe(true);
    expect(m.receiverNote).toMatch(/Received the above goods/);
    expect(m.totals.at(-1)?.label).toBe("Total value");
    expect(m.bank).toBeNull();
  });

  it("prints its purpose, return-by date and transport details", () => {
    const meta = Object.fromEntries(buildSheetModel(challan, classicTemplate()).meta.map((r) => [r.label, r.value]));
    expect(meta["Challan date"]).toBeTruthy();
    expect(meta.Purpose).toBe("Job work");
    expect(meta["Return by"]).toBeTruthy();
    expect(meta["Mode of transport"]).toBe("Road");
    expect(meta["Vehicle number"]).toBe("KA01AB1234");
    expect(meta["LR number"]).toMatch(/^LR-778 dated/);
  });

  it("prints on every layout with the consignee, the copy and the receiver's acknowledgement", () => {
    for (const baseId of BASE_TEMPLATE_IDS) {
      const template = { id: baseId, baseId, name: baseId, options: defaultTemplateOptions(baseId) };
      const html = renderToStaticMarkup(createElement(PrintableDocument, { doc: challan, copy: "supplier", template }));
      expect(html, baseId).toContain("Delivery challan");
      expect(html, baseId).toContain("TRIPLICATE FOR CONSIGNER");
      expect(html, baseId).toContain("Received the above goods in good condition");
    }
  });

  it("is named on the invoice made from it", () => {
    const invoice: BillingDocument = {
      ...sampleDocument(),
      convertedFrom: { id: "d1", number: "DC/26-27/0001", docType: "delivery_challan", issueDate: "2026-11-20" },
    };
    const meta = buildSheetModel(invoice, classicTemplate()).meta;
    expect(meta.find((r) => r.label === "Delivery challan")?.value).toMatch(/^DC\/26-27\/0001 dated/);
  });
});
