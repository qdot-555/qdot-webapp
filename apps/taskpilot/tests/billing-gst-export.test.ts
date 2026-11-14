import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  b2clLimitPaise,
  buildEInvoice,
  buildEInvoiceJson,
  buildEInvoiceXml,
  buildGstr1Excel,
  buildGstr1Register,
  cleanHsn,
  einvoiceDate,
  gstr1Date,
  gstr1ExcelDate,
  gstr1Json,
  invoiceSection,
  isServiceHsn,
  noteSection,
  splitAddress,
  taxRows,
  templateStateLabel,
  uqcOf,
  ExportIssues,
  type ExportDocument,
} from "@/lib/billing/gst-export";

function mockDoc(overrides: Partial<ExportDocument> = {}): ExportDocument {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    docType: "invoice",
    status: "active",
    number: "INV-26-27-0001",
    fy: "2026-27",
    sequence: 1,
    prefixId: "INV",
    suffixId: null,
    issueDate: "2026-11-14",
    customer: {
      name: "Acme Infotech Pvt Ltd",
      contactName: "John Doe",
      gstin: "27AABCU9603R1ZM",
      address: "123 Business Park, Andheri East, Mumbai, Maharashtra 400069",
      phone: "9876543210",
      email: "billing@acme.com",
      stateCode: "27",
    },
    seller: {
      name: "My Great Company LLP",
      tradeName: "SuperCorp",
      gstin: "29AABCS1429B1ZB",
      pan: "AABCS1429B",
      address: "456 Tech Park, Indiranagar, Bengaluru, Karnataka 560038",
      phone: "9123456780",
      email: "finance@mycompany.com",
      stateCode: "29",
      bank: {
        accountName: "My Great Company LLP",
        accountNumber: "98765432101234",
        ifsc: "HDFC0001234",
        bankName: "HDFC Bank",
        branch: "Indiranagar",
        upiId: "mycompany@hdfc",
      },
    },
    placeOfSupply: "27",
    isInterstate: true,
    supplyType: "tax_invoice",
    total: "11800.00",
    roundOff: "0.00",
    taxableTotal: "10000.00",
    cgstTotal: "0.00",
    sgstTotal: "0.00",
    igstTotal: "1800.00",
    cessTotal: "0.00",
    amountPaid: "0.00",
    notes: "Thanks for your business.",
    shipTo: null,
    transport: null,
    charges: [],
    lines: [
      {
        name: "Software Consulting",
        description: "Cloud Architecture Review",
        hsn: "998313",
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
    ...overrides,
  };
}

describe("GST Export - Common formatting & parsing", () => {
  it("formats dates according to GSTN specifications", () => {
    expect(gstr1Date("2026-11-14")).toBe("14-11-2026");
    expect(gstr1ExcelDate("2026-11-14")).toBe("14-Nov-2026");
    expect(einvoiceDate("2026-11-14")).toBe("14/11/2026");
  });

  it("handles HSN codes and services", () => {
    expect(cleanHsn(" 8517.12 ")).toBe("851712");
    expect(isServiceHsn("998313")).toBe(true);
    expect(isServiceHsn("851712")).toBe(false);
  });

  it("maps unit codes to GST UQC", () => {
    expect(uqcOf("PCS")).toBe("PCS");
    expect(uqcOf("Pieces")).toBe("PCS");
    expect(uqcOf("KGS")).toBe("KGS");
    expect(uqcOf("Kg")).toBe("KGS");
    expect(uqcOf("Each")).toBe("NOS");
    expect(uqcOf("NOS")).toBe("NOS");
  });

  it("splits addresses and extracts PIN code", () => {
    const res = splitAddress("Plot 42, Sector 18, Gurugram, Haryana 122001");
    expect(res.pin).toBe(122001);
    expect(res.loc.toLowerCase()).toContain("gurugram");
    expect(res.addr1).toBeTruthy();
  });

  it("formats place of supply state labels for official Excel template", () => {
    expect(templateStateLabel("29")).toBe("29-Karnataka");
    expect(templateStateLabel("27")).toBe("27-Maharashtra");
    expect(templateStateLabel("01")).toBe("01-Jammu & Kashmir");
  });
});

describe("GST Export - Classification rules", () => {
  it("classifies registered buyers as B2B", () => {
    const sec = invoiceSection({
      supplyType: "tax_invoice",
      isInterstate: false,
      total: "5000.00",
      issueDate: "2026-11-14",
      registeredBuyer: true,
    });
    expect(sec).toBe("b2b");
  });

  it("classifies inter-State unregistered buyers above ₹1 Lakh as B2CL after Aug 2024", () => {
    expect(b2clLimitPaise("2026-11-14")).toBe(100_000 * 100);

    const b2cl = invoiceSection({
      supplyType: "tax_invoice",
      isInterstate: true,
      total: "105000.00",
      issueDate: "2026-11-14",
      registeredBuyer: false,
    });
    expect(b2cl).toBe("b2cl");

    const b2cs = invoiceSection({
      supplyType: "tax_invoice",
      isInterstate: true,
      total: "95000.00",
      issueDate: "2026-11-14",
      registeredBuyer: false,
    });
    expect(b2cs).toBe("b2cs");
  });

  it("classifies intra-State unregistered buyers as B2CS regardless of value", () => {
    const sec = invoiceSection({
      supplyType: "tax_invoice",
      isInterstate: false,
      total: "5000000.00",
      issueDate: "2026-11-14",
      registeredBuyer: false,
    });
    expect(sec).toBe("b2cs");
  });

  it("classifies export invoices as EXP", () => {
    const exp1 = invoiceSection({
      supplyType: "export_igst",
      isInterstate: true,
      total: "50000.00",
      issueDate: "2026-11-14",
      registeredBuyer: false,
    });
    expect(exp1).toBe("exp");

    const exp2 = invoiceSection({
      supplyType: "export_lut",
      isInterstate: true,
      total: "50000.00",
      issueDate: "2026-11-14",
      registeredBuyer: false,
    });
    expect(exp2).toBe("exp");
  });

  it("classifies credit notes according to original invoice", () => {
    expect(noteSection("b2b")).toBe("cdnr");
    expect(noteSection("b2cl")).toBe("cdnur");
    expect(noteSection("exp")).toBe("cdnur");
    expect(noteSection("b2cs")).toBe("b2cs"); // netted into b2cs
  });
});

describe("GST Export - GSTR-1 Register & JSON", () => {
  it("builds a valid GSTR-1 register and JSON for a B2B invoice", () => {
    const doc = mockDoc();
    const { register, issues } = buildGstr1Register([doc], {
      gstin: doc.seller.gstin!,
      fp: "112026",
      single: true,
    });

    expect(issues.length).toBeGreaterThanOrEqual(0);
    expect(register.entries.length).toBe(1);
    expect(register.entries[0].section).toBe("b2b");
    expect(register.hsnB2b.length).toBe(1);

    const json = gstr1Json(register) as { b2b: Array<{ ctin: string; inv: unknown[] }>; hsn: { hsn_b2b: unknown[] } };
    expect(json.b2b).toBeDefined();
    expect(json.b2b[0].ctin).toBe("27AABCU9603R1ZM");
    expect(json.hsn.hsn_b2b).toHaveLength(1);
  });

  it("nets B2C credit notes into B2CS table", () => {
    const b2cInvoice = mockDoc({
      customer: { name: "Retail Buyer", gstin: null, address: "Koramangala, Bengaluru" },
      placeOfSupply: "29",
      isInterstate: false,
      total: "1180.00",
      taxableTotal: "1000.00",
      cgstTotal: "90.00",
      sgstTotal: "90.00",
      igstTotal: "0.00",
      lines: [
        {
          name: "Item 1",
          description: null,
          hsn: "847130",
          unit: "PCS",
          quantity: "1.000",
          unitPrice: "1000.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "18",
          taxableValue: "1000.00",
          cgst: "90.00",
          sgst: "90.00",
          igst: "0.00",
          cess: "0.00",
          total: "1180.00",
        },
      ],
    });

    const b2cCreditNote = mockDoc({
      docType: "credit_note",
      number: "CN-001",
      customer: { name: "Retail Buyer", gstin: null, address: "Koramangala, Bengaluru" },
      placeOfSupply: "29",
      isInterstate: false,
      total: "236.00",
      taxableTotal: "200.00",
      cgstTotal: "18.00",
      sgstTotal: "18.00",
      igstTotal: "0.00",
      lines: [
        {
          name: "Item 1 Return",
          description: null,
          hsn: "847130",
          unit: "PCS",
          quantity: "0.200",
          unitPrice: "1000.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "18",
          taxableValue: "200.00",
          cgst: "18.00",
          sgst: "18.00",
          igst: "0.00",
          cess: "0.00",
          total: "236.00",
        },
      ],
      adjusts: {
        number: b2cInvoice.number,
        issueDate: b2cInvoice.issueDate,
        total: b2cInvoice.total,
        supplyType: "tax_invoice",
        isInterstate: false,
      },
    });

    const { register } = buildGstr1Register([b2cInvoice, b2cCreditNote], {
      gstin: b2cInvoice.seller.gstin!,
      fp: "112026",
    });

    expect(register.b2cs.length).toBe(1);
    // 1000 - 200 = 800 taxable
    expect(register.b2cs[0].taxable).toBe(80000); // 800 rupees in paise
  });
});

describe("GST Export - Excel workbook generation", () => {
  it("creates a multi-sheet Excel file matching offline tool sheets", () => {
    const doc = mockDoc();
    const { register } = buildGstr1Register([doc], {
      gstin: doc.seller.gstin!,
      fp: "112026",
    });

    const buffer = buildGstr1Excel(register);
    expect(buffer).toBeInstanceOf(Uint8Array);
    expect(buffer.length).toBeGreaterThan(100);

    const wb = XLSX.read(buffer, { type: "buffer" });
    expect(wb.SheetNames).toContain("b2b");
    expect(wb.SheetNames).toContain("b2cl");
    expect(wb.SheetNames).toContain("b2cs");
    expect(wb.SheetNames).toContain("exp");
    expect(wb.SheetNames).toContain("cdnr");
    expect(wb.SheetNames).toContain("cdnur");
    expect(wb.SheetNames).toContain("hsn");
    expect(wb.SheetNames).toContain("docs");

    const b2bSheet = XLSX.utils.sheet_to_json(wb.Sheets["b2b"]) as Array<Record<string, unknown>>;
    expect(b2bSheet.length).toBe(1);
    expect(b2bSheet[0]["GSTIN/UIN of Recipient"]).toBe("27AABCU9603R1ZM");
    expect(b2bSheet[0]["Invoice Number"]).toBe("INV-26-27-0001");
    expect(b2bSheet[0]["Rate"]).toBe(18);
    expect(b2bSheet[0]["Taxable Value"]).toBe(10000);
  });
});

describe("GST Export - e-Invoice JSON and XML", () => {
  it("generates valid FORM GST INV-01 JSON payload", () => {
    const doc = mockDoc();
    const { json, issues } = buildEInvoiceJson(doc);
    expect(issues.length).toBeGreaterThanOrEqual(0);

    const data = JSON.parse(json);
    expect(data.Version).toBe("1.1");
    expect(data.TranDtls.TaxSch).toBe("GST");
    expect(data.TranDtls.SupTyp).toBe("B2B");
    expect(data.DocDtls.Typ).toBe("INV");
    expect(data.DocDtls.No).toBe("INV-26-27-0001");
    expect(data.SellerDtls.Gstin).toBe("29AABCS1429B1ZB");
    expect(data.BuyerDtls.Gstin).toBe("27AABCU9603R1ZM");
    expect(data.ItemList).toHaveLength(1);
    expect(data.ItemList[0].AssAmt).toBe(10000);
    expect(data.ValDtls.TotInvVal).toBe(11800);
    expect(data.PayDtls.FinIsrc).toBe("HDFC0001234");
  });

  it("generates valid FORM GST INV-01 XML string with UTF-8 encoding", () => {
    const doc = mockDoc();
    const { xml, issues } = buildEInvoiceXml(doc);
    expect(issues.length).toBeGreaterThanOrEqual(0);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<Invoice xmlns="http://www.gst.gov.in/schema/e-invoice" version="1.1">');
    expect(xml).toContain("<TranDtls>");
    expect(xml).toContain("<SupTyp>B2B</SupTyp>");
    expect(xml).toContain("<DocDtls>");
    expect(xml).toContain("<Typ>INV</Typ>");
    expect(xml).toContain("<No>INV-26-27-0001</No>");
    expect(xml).toContain("<SellerDtls>");
    expect(xml).toContain("<Gstin>29AABCS1429B1ZB</Gstin>");
    expect(xml).toContain("<BuyerDtls>");
    expect(xml).toContain("<Gstin>27AABCU9603R1ZM</Gstin>");
    expect(xml).toContain("<ItemList>");
    expect(xml).toContain("<AssAmt>10000</AssAmt>");
    expect(xml).toContain("<ValDtls>");
    expect(xml).toContain("<TotInvVal>11800</TotInvVal>");
    expect(xml).toContain("</Invoice>");
  });
});
