import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({ loadExportDocument: vi.fn() }));

vi.mock("@/lib/billing/server", async () => {
  const { NextResponse } = await import("next/server");
  return {
    billingError: (error: string, status: number) => NextResponse.json({ ok: false, error }, { status }),
    billingFailure: (_e: unknown, what: string) => NextResponse.json({ ok: false, error: `Could not ${what}` }, { status: 500 }),
    isUuid: (v: string) => /^[0-9a-f-]{36}$/.test(v),
    requireBillingContext: async () => ({
      ctx: { userId: "u1", orgId: "org-1", workspaceId: "ws-1", canEdit: false, canManage: false },
    }),
  };
});

vi.mock("@/lib/billing/gst-export/server", () => ({
  loadExportDocument: fake.loadExportDocument,
}));

import { GET } from "@/app/api/billing/documents/[id]/export/route";
import type { ExportDocument } from "@/lib/billing/gst-export";

const ID = "7ca198ab-db3b-4b3a-a557-c280da3c8827";

const get = (id: string, query = "") =>
  GET(new NextRequest(`http://localhost/api/billing/documents/${id}/export${query}`), {
    params: Promise.resolve({ id }),
  });

const validDoc: ExportDocument = {
  id: ID,
  docType: "invoice",
  status: "active",
  number: "INV/26-27/0001",
  fy: "2026-27",
  sequence: 1,
  prefixId: "INV",
  suffixId: null,
  issueDate: "2026-11-14",
  customer: {
    name: "Customer A",
    contactName: null,
    gstin: "27AABCU9603R1ZM",
    address: "123 Street, Mumbai 400001",
    phone: "9876543210",
    email: "cust@a.com",
    stateCode: "27",
  },
  seller: {
    name: "Seller X",
    tradeName: null,
    gstin: "29AABCS1429B1ZB",
    pan: "AABCS1429B",
    address: "456 Avenue, Bengaluru 560001",
    phone: "9123456780",
    email: "seller@x.com",
    stateCode: "29",
  },
  placeOfSupply: "27",
  isInterstate: true,
  supplyType: "tax_invoice",
  total: "1180.00",
  roundOff: "0.00",
  taxableTotal: "1000.00",
  cgstTotal: "0.00",
  sgstTotal: "0.00",
  igstTotal: "180.00",
  cessTotal: "0.00",
  amountPaid: "0.00",
  notes: null,
  shipTo: null,
  transport: null,
  charges: [],
  lines: [
    {
      name: "Widget",
      description: null,
      hsn: "847130",
      unit: "PCS",
      quantity: "1.000",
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

beforeEach(() => {
  fake.loadExportDocument.mockReset().mockResolvedValue(validDoc);
});

describe("GET /api/billing/documents/[id]/export", () => {
  it("exports e-invoice JSON by default", async () => {
    const res = await get(ID, "?format=json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="INV-26-27-0001-einvoice.json"');

    const body = await res.json();
    expect(body.Version).toBe("1.1");
    expect(body.DocDtls.No).toBe("INV/26-27/0001");
  });

  it("exports GSTR-1 JSON when kind=gstr1", async () => {
    const res = await get(ID, "?format=json&kind=gstr1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="INV-26-27-0001-gstr1.json"');

    const body = await res.json();
    expect(body.gstin).toBe("29AABCS1429B1ZB");
    expect(body.b2b).toBeDefined();
  });

  it("exports GSTR-1 offline tool Excel workbook", async () => {
    const res = await get(ID, "?format=excel");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="INV-26-27-0001-gst.xlsx"');
  });

  it("exports FORM GST INV-01 XML", async () => {
    const res = await get(ID, "?format=xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="INV-26-27-0001-gst.xml"');

    const text = await res.text();
    expect(text).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(text).toContain("<Invoice");
    expect(text).toContain("<No>INV/26-27/0001</No>");
  });

  it("rejects draft documents", async () => {
    fake.loadExportDocument.mockResolvedValue({ ...validDoc, status: "draft" });
    const res = await get(ID, "?format=json");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Draft documents must be issued");
  });

  it("rejects quotations", async () => {
    fake.loadExportDocument.mockResolvedValue({ ...validDoc, docType: "quotation" });
    const res = await get(ID, "?format=json");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Quotations cannot be exported");
  });

  it("rejects cancelled documents for e-invoice export", async () => {
    fake.loadExportDocument.mockResolvedValue({ ...validDoc, status: "cancelled" });
    const res = await get(ID, "?format=json");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.toLowerCase()).toContain("cancelled");
  });

  it("handles case-insensitive format parameter (JSON, EXCEL, XML, XLSX)", async () => {
    const resJson = await get(ID, "?format=JSON");
    expect(resJson.status).toBe(200);

    const resExcel = await get(ID, "?format=EXCEL");
    expect(resExcel.status).toBe(200);

    const resXlsx = await get(ID, "?format=XLSX");
    expect(resXlsx.status).toBe(200);

    const resXml = await get(ID, "?format=XML");
    expect(resXml.status).toBe(200);
  });

  it("rejects unsupported export format", async () => {
    const res = await get(ID, "?format=csv");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Invalid export format");
  });

  it("exports credit note with original invoice reference in e-Invoice JSON", async () => {
    const cnDoc: ExportDocument = {
      ...validDoc,
      docType: "credit_note",
      number: "CN-26-27-0001",
      adjusts: {
        number: "INV-26-27-0001",
        issueDate: "2026-11-14",
        total: "1180.00",
        supplyType: "tax_invoice",
        isInterstate: true,
      },
    };
    fake.loadExportDocument.mockResolvedValue(cnDoc);

    const res = await get(ID, "?format=json");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.DocDtls.Typ).toBe("CRN");
    expect(body.RefDtls?.PrecDocDtls?.[0].InvNo).toBe("INV-26-27-0001");
  });
});
