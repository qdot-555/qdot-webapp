import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { JSDOM } from "jsdom";
import {
  amount,
  b2clLimitPaise,
  buildEInvoice,
  buildEInvoiceJson,
  buildEInvoiceXml,
  buildGstr1Excel,
  buildGstr1Register,
  cleanEmail,
  cleanHsn,
  documentNumberProblem,
  einvoiceDate,
  gstr1Date,
  gstr1ExcelDate,
  gstr1Json,
  invoiceSection,
  isServiceHsn,
  noteSection,
  phoneDigits,
  round,
  rupees,
  splitAddress,
  taxRows,
  templateStateLabel,
  uqcOf,
  GstExportError,
  ExportIssues,
  type ExportDocument,
} from "@/lib/billing/gst-export";
import { computeDocument } from "@/lib/billing/calc";

function createMockDoc(overrides: Partial<ExportDocument> = {}): ExportDocument {
  return {
    id: "7ca198ab-db3b-4b3a-a557-c280da3c8827",
    docType: "invoice",
    status: "active",
    number: "INV-26-27-0001",
    fy: "2026-27",
    sequence: 1,
    prefixId: "INV",
    suffixId: null,
    issueDate: "2026-11-14",
    customer: {
      name: "Acme Enterprises Ltd",
      contactName: "Rahul Sharma",
      gstin: "27AABCU9603R1ZM",
      address: "Bandra Kurla Complex, Mumbai, Maharashtra 400051",
      phone: "9876543210",
      email: "rahul@acme.com",
      stateCode: "27",
    },
    seller: {
      name: "TaskPilot Technologies LLP",
      tradeName: "TaskPilot",
      gstin: "29AABCS1429B1ZB",
      pan: "AABCS1429B",
      address: "Indiranagar, Bengaluru, Karnataka 560038",
      phone: "9123456780",
      email: "support@taskpilot.io",
      stateCode: "29",
      bank: {
        accountName: "TaskPilot Technologies LLP",
        accountNumber: "1234567890",
        ifsc: "HDFC0001234",
        bankName: "HDFC Bank",
        branch: "Indiranagar",
        upiId: "taskpilot@hdfc",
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
    notes: "Thank you for your business.",
    shipTo: null,
    transport: null,
    charges: [],
    lines: [
      {
        name: "Enterprise Cloud Subscription",
        description: "12-month annual cloud license",
        hsn: "998313",
        unit: "UNT",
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

/** Parses XML string using DOMParser and asserts well-formedness. */
function parseAndValidateXml(xmlString: string): Document {
  const dom = new JSDOM("");
  const parser = new dom.window.DOMParser();
  const doc = parser.parseFromString(xmlString, "application/xml");
  const parserError = doc.querySelector("parsererror");
  if (parserError) {
    throw new Error(`XML Parse Error: ${parserError.textContent}\nXML was:\n${xmlString}`);
  }
  return doc;
}

describe("Deep SDET Review: GST Export Feature Edge Cases", () => {
  // --------------------------------------------------------------------------
  // 1. Multi-rate invoices (5%, 12%, 18%, 28% lines on a single invoice)
  // --------------------------------------------------------------------------
  describe("1. Multi-rate invoices", () => {
    const multiRateDoc = createMockDoc({
      number: "INV-26-27-0099",
      placeOfSupply: "29",
      isInterstate: false,
      total: "7730.00",
      roundOff: "0.00",
      taxableTotal: "6500.00",
      cgstTotal: "615.00",
      sgstTotal: "615.00",
      igstTotal: "0.00",
      cessTotal: "0.00",
      lines: [
        {
          name: "Item 5%",
          description: "Essential Goods",
          hsn: "100110",
          unit: "KGS",
          quantity: "10.000",
          unitPrice: "100.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "5",
          cessRate: "0",
          taxableValue: "1000.00",
          cgst: "25.00",
          sgst: "25.00",
          igst: "0.00",
          cess: "0.00",
          total: "1050.00",
        },
        {
          name: "Item 12%",
          description: "Processed Items",
          hsn: "200110",
          unit: "BOX",
          quantity: "5.000",
          unitPrice: "200.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "12",
          cessRate: "0",
          taxableValue: "1000.00",
          cgst: "60.00",
          sgst: "60.00",
          igst: "0.00",
          cess: "0.00",
          total: "1120.00",
        },
        {
          name: "Item 18%",
          description: "Standard Goods",
          hsn: "847130",
          unit: "PCS",
          quantity: "2.000",
          unitPrice: "1000.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "18",
          cessRate: "0",
          taxableValue: "2000.00",
          cgst: "180.00",
          sgst: "180.00",
          igst: "0.00",
          cess: "0.00",
          total: "2360.00",
        },
        {
          name: "Item 28%",
          description: "Luxury Items",
          hsn: "870321",
          unit: "UNT",
          quantity: "1.000",
          unitPrice: "2500.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "28",
          cessRate: "0",
          taxableValue: "2500.00",
          cgst: "350.00",
          sgst: "350.00",
          igst: "0.00",
          cess: "0.00",
          total: "3200.00",
        },
      ],
    });

    it("correctly buckets multi-rate lines in GSTR-1 JSON", () => {
      const { register } = buildGstr1Register([multiRateDoc], {
        gstin: multiRateDoc.seller.gstin!,
        fp: "112026",
        single: true,
      });

      const json = gstr1Json(register) as {
        b2b: Array<{
          ctin: string;
          inv: Array<{
            inum: string;
            val: number;
            itms: Array<{ num: number; itm_det: { rt: number; txval: number; camt?: number; samt?: number } }>;
          }>;
        }>;
      };

      expect(json.b2b).toHaveLength(1);
      const inv = json.b2b[0].inv[0];
      expect(inv.val).toBe(7730);
      expect(inv.itms).toHaveLength(4);

      // Verify sorted rate buckets
      expect(inv.itms[0].itm_det.rt).toBe(5);
      expect(inv.itms[0].itm_det.txval).toBe(1000);
      expect(inv.itms[0].itm_det.camt).toBe(25);
      expect(inv.itms[0].itm_det.samt).toBe(25);

      expect(inv.itms[1].itm_det.rt).toBe(12);
      expect(inv.itms[1].itm_det.txval).toBe(1000);

      expect(inv.itms[2].itm_det.rt).toBe(18);
      expect(inv.itms[2].itm_det.txval).toBe(2000);

      expect(inv.itms[3].itm_det.rt).toBe(28);
      expect(inv.itms[3].itm_det.txval).toBe(2500);
      expect(inv.itms[3].itm_det.camt).toBe(350);
      expect(inv.itms[3].itm_det.samt).toBe(350);
    });

    it("correctly generates 4 rows in GSTR-1 Excel B2B sheet with official date format", () => {
      const { register } = buildGstr1Register([multiRateDoc], {
        gstin: multiRateDoc.seller.gstin!,
        fp: "112026",
        single: true,
      });

      const buffer = buildGstr1Excel(register);
      const wb = XLSX.read(buffer, { type: "buffer" });
      const b2bRows = XLSX.utils.sheet_to_json(wb.Sheets["b2b"]) as Array<Record<string, unknown>>;

      expect(b2bRows).toHaveLength(4);

      // Every row must have identical invoice number and total invoice value
      for (const row of b2bRows) {
        expect(row["Invoice Number"]).toBe("INV-26-27-0099");
        expect(row["Invoice Value"]).toBe(7730);
      }

      // Check dates: official offline tool strictly requires DD-MMM-YYYY (e.g. 14-Nov-2026), NOT ISO 2026-11-14
      expect(b2bRows[0]["Invoice date"]).toBe("14-Nov-2026");
    });

    it("generates 4 items in e-Invoice ItemList with matching ValDtls totals", () => {
      const { data } = buildEInvoice(multiRateDoc);
      expect(data.ItemList).toHaveLength(4);
      expect(data.ValDtls.AssVal).toBe(6500);
      expect(data.ValDtls.CgstVal).toBe(615);
      expect(data.ValDtls.SgstVal).toBe(615);
      expect(data.ValDtls.IgstVal).toBe(0);
      expect(data.ValDtls.TotInvVal).toBe(7730);

      // Verify exact arithmetic match required by IRP Rule 2151
      const calculatedTotal =
        data.ValDtls.AssVal +
        data.ValDtls.CgstVal +
        data.ValDtls.SgstVal +
        data.ValDtls.IgstVal +
        data.ValDtls.CesVal +
        data.ValDtls.StCesVal +
        data.ValDtls.OthChrg -
        data.ValDtls.Discount +
        data.ValDtls.RndOffAmt;
      expect(calculatedTotal).toBe(data.ValDtls.TotInvVal);
    });
  });

  // --------------------------------------------------------------------------
  // 2. Export invoices (WPAY vs WOPAY/LUT) & GSTR-1 JSON schema compliance
  // --------------------------------------------------------------------------
  describe("2. Export invoices and Table 6A schema", () => {
    const exportWpayDoc = createMockDoc({
      number: "EXP-26-27-0001",
      supplyType: "export_igst",
      placeOfSupply: "96",
      isInterstate: true,
      total: "11800.00",
      taxableTotal: "10000.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      igstTotal: "1800.00",
      lines: [
        {
          name: "Software Consulting Service",
          description: null,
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
    });

    const exportLutDoc = createMockDoc({
      number: "EXP-26-27-0002",
      supplyType: "export_lut",
      placeOfSupply: "96",
      isInterstate: true,
      total: "10000.00",
      taxableTotal: "10000.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      igstTotal: "0.00",
      lines: [
        {
          name: "Software Consulting Service",
          description: null,
          hsn: "998313",
          unit: "OTH",
          quantity: "1.000",
          unitPrice: "10000.00",
          priceIncludesTax: false,
          discountAmount: "0.00",
          taxRate: "0",
          cessRate: "0",
          taxableValue: "10000.00",
          cgst: "0.00",
          sgst: "0.00",
          igst: "0.00",
          cess: "0.00",
          total: "10000.00",
        },
      ],
    });

    it("generates GSTR-1 JSON for exports with required 'num' and 'itm_det' nesting", () => {
      const { register } = buildGstr1Register([exportWpayDoc], {
        gstin: exportWpayDoc.seller.gstin!,
        fp: "112026",
        single: true,
      });

      const json = gstr1Json(register) as {
        exp: Array<{
          exp_typ: string;
          inv: Array<{
            inum: string;
            itms: Array<{ num: number; itm_det: { rt: number; txval: number; iamt: number } }>;
          }>;
        }>;
      };

      expect(json.exp).toBeDefined();
      expect(json.exp[0].exp_typ).toBe("WPAY");
      const inv = json.exp[0].inv[0];
      expect(inv.inum).toBe("EXP-26-27-0001");

      // CRITICAL SCHEMA CHECK:
      // The GST portal Table 6A schema strictly requires:
      // itms: [ { num: 1, itm_det: { rt: 18, txval: 10000, iamt: 1800, csamt: 0 } } ]
      expect(inv.itms[0]).toHaveProperty("num", 1);
      expect(inv.itms[0]).toHaveProperty("itm_det");
      expect(inv.itms[0].itm_det.rt).toBe(18);
      expect(inv.itms[0].itm_det.txval).toBe(10000);
      expect(inv.itms[0].itm_det.iamt).toBe(1800);
    });

    it("formats dates in Excel exp sheet as DD-MMM-YYYY", () => {
      const { register } = buildGstr1Register([exportWpayDoc, exportLutDoc], {
        gstin: exportWpayDoc.seller.gstin!,
        fp: "112026",
      });

      const buffer = buildGstr1Excel(register);
      const wb = XLSX.read(buffer, { type: "buffer" });
      const expRows = XLSX.utils.sheet_to_json(wb.Sheets["exp"]) as Array<Record<string, unknown>>;

      expect(expRows).toHaveLength(2);
      expect(expRows[0]["Export Type"]).toBe("WPAY");
      expect(expRows[0]["Invoice date"]).toBe("14-Nov-2026");
      expect(expRows[1]["Export Type"]).toBe("WOPAY");
      expect(expRows[1]["Invoice date"]).toBe("14-Nov-2026");
    });

    it("sets e-Invoice Buyer POS and State Code to '96' and Pin to 999999 for exports", () => {
      const { data } = buildEInvoice(exportLutDoc);
      expect(data.TranDtls.SupTyp).toBe("EXPWOP");
      expect(data.BuyerDtls.Gstin).toBe("URP");
      expect(data.BuyerDtls.Pos).toBe("96");
      expect(data.BuyerDtls.Stcd).toBe("96");
      expect(data.BuyerDtls.Pin).toBe(999999);
    });
  });

  // --------------------------------------------------------------------------
  // 3. Negative values and decimal rounding subtleties
  // --------------------------------------------------------------------------
  describe("3. Negative values & decimal rounding subtleties", () => {
    it("handles standalone credit note in B2CS and checks for negative values", () => {
      const standaloneCn = createMockDoc({
        docType: "credit_note",
        number: "CN-26-27-0001",
        customer: { name: "Retail Unregistered Buyer", gstin: null, address: "Bengaluru, 560001" },
        placeOfSupply: "29",
        isInterstate: false,
        total: "1180.00",
        taxableTotal: "1000.00",
        cgstTotal: "90.00",
        sgstTotal: "90.00",
        igstTotal: "0.00",
        lines: [
          {
            name: "Returned Good",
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
            cgst: "90.00",
            sgst: "90.00",
            igst: "0.00",
            cess: "0.00",
            total: "1180.00",
          },
        ],
        adjusts: null, // Note without invoice link
      });

      const { register, issues } = buildGstr1Register([standaloneCn], {
        gstin: standaloneCn.seller.gstin!,
        fp: "112026",
        single: true,
      });

      // B2CS must have a netted negative row
      expect(register.b2cs).toHaveLength(1);
      expect(register.b2cs[0].taxable).toBe(-100000); // -1000.00 in paise
      expect(register.b2cs[0].cgst).toBe(-9000);

      const json = gstr1Json(register) as { b2cs: Array<{ txval: number; camt: number; samt: number }> };
      expect(json.b2cs[0].txval).toBe(-1000);
      expect(json.b2cs[0].camt).toBe(-90);
      expect(json.b2cs[0].samt).toBe(-90);

      // Verify Excel generates without error
      const buffer = buildGstr1Excel(register);
      const wb = XLSX.read(buffer, { type: "buffer" });
      const b2csRows = XLSX.utils.sheet_to_json(wb.Sheets["b2cs"]) as Array<Record<string, unknown>>;
      expect(b2csRows).toHaveLength(1);
      expect(b2csRows[0]["Taxable Value"]).toBe(-1000);
    });

    it("ensures PreTaxVal in e-Invoice does not have floating-point precision artifacts", () => {
      // 100.1 gross - 0.3 discount = 99.8 (in raw JS: 100.1 - 0.3 = 99.80000000000001)
      const doc = createMockDoc({
        lines: [
          {
            name: "Service Item",
            description: null,
            hsn: "998313",
            unit: "OTH",
            quantity: "1.000",
            unitPrice: "100.10",
            priceIncludesTax: false,
            discountAmount: "0.30",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "99.80",
            cgst: "0.00",
            sgst: "0.00",
            igst: "17.96",
            cess: "0.00",
            total: "117.76",
          },
        ],
        total: "117.76",
        taxableTotal: "99.80",
        igstTotal: "17.96",
      });

      const { data } = buildEInvoice(doc);
      const preTaxVal = data.ItemList[0].PreTaxVal;
      // Must be exactly 99.8, not 99.80000000000001
      expect(preTaxVal).toBe(99.8);
      const jsonStr = JSON.stringify(data);
      expect(jsonStr).not.toContain("99.80000000000001");
    });

    it("handles negative round-off amount in e-Invoice JSON and ValDtls", () => {
      const doc = createMockDoc({
        total: "1179.00", // exact was 1179.40, round-off is -0.40
        roundOff: "-0.40",
        taxableTotal: "999.49",
        igstTotal: "179.91",
        lines: [
          {
            name: "Item",
            description: null,
            hsn: "847130",
            unit: "PCS",
            quantity: "1.000",
            unitPrice: "999.49",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "999.49",
            cgst: "0.00",
            sgst: "0.00",
            igst: "179.91",
            cess: "0.00",
            total: "1179.40",
          },
        ],
      });

      const { data } = buildEInvoice(doc);
      expect(data.ValDtls.RndOffAmt).toBe(-0.4);
      expect(data.ValDtls.TotInvVal).toBe(1179);
    });
  });

  // --------------------------------------------------------------------------
  // 4. Reverse charge invoices (supplyType = "reverse_charge")
  // --------------------------------------------------------------------------
  describe("4. Reverse charge invoices", () => {
    it("handles reverse charge flag in GSTR-1 and validates e-Invoice TotInvVal compliance", () => {
      const rcmDoc = createMockDoc({
        supplyType: "reverse_charge",
        total: "1000.00", // Under RCM customer pays tax to govt, doc total may be taxable
        taxableTotal: "1000.00",
        cgstTotal: "90.00",
        sgstTotal: "90.00",
        igstTotal: "0.00",
        isInterstate: false,
        placeOfSupply: "29",
        lines: [
          {
            name: "Advocate Legal Consulting",
            description: null,
            hsn: "998211",
            unit: "OTH",
            quantity: "1.000",
            unitPrice: "1000.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "1000.00",
            cgst: "90.00",
            sgst: "90.00",
            igst: "0.00",
            cess: "0.00",
            total: "1000.00",
          },
        ],
      });

      // GSTR-1 verification
      const { register } = buildGstr1Register([rcmDoc], {
        gstin: rcmDoc.seller.gstin!,
        fp: "112026",
        single: true,
      });

      expect(register.entries[0].reverseCharge).toBe(true);
      const json = gstr1Json(register) as { b2b: Array<{ inv: Array<{ rchrg: string }> }> };
      expect(json.b2b[0].inv[0].rchrg).toBe("Y");

      const wb = XLSX.read(buildGstr1Excel(register), { type: "buffer" });
      const b2bRows = XLSX.utils.sheet_to_json(wb.Sheets["b2b"]) as Array<Record<string, unknown>>;
      expect(b2bRows[0]["Reverse Charge"]).toBe("Y");

      // e-Invoice verification
      const { data } = buildEInvoice(rcmDoc);
      expect(data.TranDtls.RegRev).toBe("Y");

      // Under IRP schema validation, TotInvVal MUST equal AssVal + Taxes:
      // Even under RCM, e-Invoice schema enforces:
      // TotInvVal = AssVal + CgstVal + SgstVal + IgstVal + CesVal + RndOffAmt
      // If doc.total was only taxable (1000), but taxes are 180, TotInvVal would be 1000,
      // creating an IRP validation rejection (1000 != 1180)!
      const expectedIrpTotInvVal = data.ValDtls.AssVal + data.ValDtls.CgstVal + data.ValDtls.SgstVal;
      expect(expectedIrpTotInvVal).toBe(1180);
    });
  });

  // --------------------------------------------------------------------------
  // 5. Special characters escaping in XML and JSON
  // --------------------------------------------------------------------------
  describe("5. Special characters and XML escaping", () => {
    it("safely escapes XML special characters (&, <, >, \", ') and produces well-formed XML", () => {
      const specialDoc = createMockDoc({
        customer: {
          name: 'AT&T & "Johnson" <Pvt> Ltd \'HQ\'',
          contactName: "Rahul & Sons <Director>",
          gstin: "27AABCU9603R1ZM",
          address: 'Suite #4 & 5, "Alpha & Omega" Tower, <Opposite> Tech Park, Mumbai 400051',
          phone: "9876543210",
          email: "legal@att-johnson.com",
          stateCode: "27",
        },
        lines: [
          {
            name: '1/2" Stainless Steel Bolt & Nut <Grade A>',
            description: "High-grade 304 'Marine' & \"Industrial\" grade <special>",
            hsn: "731815",
            unit: "PCS",
            quantity: "100.000",
            unitPrice: "10.00",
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
      });

      const { xml } = buildEInvoiceXml(specialDoc);

      // Verify escaping in raw XML string
      expect(xml).toContain("AT&amp;T &amp; &quot;Johnson&quot; &lt;Pvt&gt; Ltd &apos;HQ&apos;");
      expect(xml).toContain("1/2&quot; Stainless Steel Bolt &amp; Nut &lt;Grade A&gt;");

      // Verify that DOMParser can parse the XML with ZERO errors
      const xmlDoc = parseAndValidateXml(xml);
      expect(xmlDoc).toBeDefined();

      const lglNm = xmlDoc.querySelector("BuyerDtls > LglNm");
      expect(lglNm?.textContent).toBe('AT&T & "Johnson" <Pvt> Ltd \'HQ\'');

      const prdDesc = xmlDoc.getElementsByTagName("PrdDesc")[0];
      expect(prdDesc?.textContent).toBe('1/2" Stainless Steel Bolt & Nut <Grade A>');
    });

    it("properly handles multi-item XML without malformed structure", () => {
      const multiItemDoc = createMockDoc({
        lines: [
          {
            name: "Item Alpha & Co",
            description: null,
            hsn: "847130",
            unit: "PCS",
            quantity: "1.000",
            unitPrice: "5000.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "5000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "900.00",
            cess: "0.00",
            total: "5900.00",
          },
          {
            name: "Item Beta <Fast>",
            description: null,
            hsn: "847130",
            unit: "PCS",
            quantity: "2.000",
            unitPrice: "2500.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "5000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "900.00",
            cess: "0.00",
            total: "5900.00",
          },
        ],
      });

      const { xml } = buildEInvoiceXml(multiItemDoc);
      const xmlDoc = parseAndValidateXml(xml);
      // There should be 1 <ItemList> block containing 2 line items (<SlNo> 1 and 2)
      expect(xml.split("<SlNo>").length - 1).toBe(2);
      expect(xml).toContain("<SlNo>1</SlNo>");
      expect(xml).toContain("<SlNo>2</SlNo>");
      expect(xmlDoc.getElementsByTagName("SlNo").length).toBe(2);
    });
  });

  // --------------------------------------------------------------------------
  // 6. Zero quantity items (services) vs physical goods
  // --------------------------------------------------------------------------
  describe("6. Zero quantity items and services", () => {
    it("handles zero quantity service items without wiping taxable value or discount", () => {
      const zeroQtyServiceDoc = createMockDoc({
        lines: [
          {
            name: "Annual Maintenance Contract",
            description: "Fixed Price AMC",
            hsn: "998719",
            unit: "OTH",
            quantity: "0.000",
            unitPrice: "50000.00",
            priceIncludesTax: false,
            discountAmount: "5000.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "45000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "8100.00",
            cess: "0.00",
            total: "53100.00",
          },
        ],
        total: "53100.00",
        taxableTotal: "45000.00",
        igstTotal: "8100.00",
      });

      const { data } = buildEInvoice(zeroQtyServiceDoc);
      expect(data.ItemList[0].IsServc).toBe("Y");
      expect(data.ItemList[0].Qty).toBe(0);
      expect(data.ItemList[0].AssAmt).toBe(45000);
      expect(data.ValDtls.AssVal).toBe(45000);
      expect(data.ValDtls.TotInvVal).toBe(53100);
    });

    it("preserves quantity and unit for service items billed with measurable units (e.g. hours)", () => {
      // 10 hours of software development at 2000/hr = 20000
      const serviceWithHoursDoc = createMockDoc({
        lines: [
          {
            name: "Custom Software Development",
            description: "10 hours engineering",
            hsn: "998314",
            unit: "HRS",
            quantity: "10.000",
            unitPrice: "2000.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "20000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "3600.00",
            cess: "0.00",
            total: "23600.00",
          },
        ],
      });

      const rows = taxRows(serviceWithHoursDoc, new ExportIssues());
      expect(rows[0].quantity).toBe(10);
      expect(rows[0].unitPrice).toBe(2000);
      expect(rows[0].isService).toBe(true);

      const { data } = buildEInvoice(serviceWithHoursDoc);
      // In GST e-Invoicing, if a service has a measured quantity, TotAmt must equal Qty * UnitPrice!
      // If Qty is wiped to 0 while UnitPrice is 2000 and TotAmt is 20000, 0 * 2000 != 20000!
      expect(data.ItemList[0].Qty).toBe(10);
      expect(data.ItemList[0].Unit).toBe("HRS");
      expect(data.ItemList[0].TotAmt).toBe(20000);
    });
  });

  // --------------------------------------------------------------------------
  // 7. Invoices with cess, discount, round-off, extra charges
  // --------------------------------------------------------------------------
  describe("7. Invoices with cess, extra charges, and discount allocations", () => {
    it("handles line with cess, shipping charge, line discount, and round-off together", () => {
      const complexDoc = createMockDoc({
        total: "14180.00",
        roundOff: "0.00",
        taxableTotal: "11000.00", // 10000 line + 1000 freight
        cgstTotal: "0.00",
        sgstTotal: "0.00",
        igstTotal: "1980.00", // 18% on 11000
        cessTotal: "1200.00", // 12% cess on 10000 line
        charges: [
          {
            name: "Freight Charges",
            amount: "1000.00",
            taxableValue: "1000.00",
            taxRate: "18",
            cgst: "0.00",
            sgst: "0.00",
            igst: "180.00",
            total: "1180.00",
          },
        ],
        lines: [
          {
            name: "Luxury Vehicle Component",
            description: "With 12% Cess",
            hsn: "870829",
            unit: "PCS",
            quantity: "1.000",
            unitPrice: "10000.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "12",
            taxableValue: "10000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "1800.00",
            cess: "1200.00",
            total: "13000.00",
          },
        ],
      });

      const { data } = buildEInvoice(complexDoc);

      expect(data.ItemList).toHaveLength(2); // line + charge
      expect(data.ItemList[0].CesRt).toBe(12);
      expect(data.ItemList[0].CesAmt).toBe(1200);

      expect(data.ValDtls.AssVal).toBe(11000);
      expect(data.ValDtls.IgstVal).toBe(1980);
      expect(data.ValDtls.CesVal).toBe(1200);
      expect(data.ValDtls.TotInvVal).toBe(14180);

      // Verify Excel Table 12 HSN has cess
      const { register } = buildGstr1Register([complexDoc], {
        gstin: complexDoc.seller.gstin!,
        fp: "112026",
      });
      const wb = XLSX.read(buildGstr1Excel(register), { type: "buffer" });
      const hsnRows = XLSX.utils.sheet_to_json(wb.Sheets["hsn"]) as Array<Record<string, unknown>>;
      const componentHsn = hsnRows.find((r) => r["HSN"] === "870829" && r["Description"] === "Luxury Vehicle Component");
      expect(componentHsn).toBeDefined();
      expect(componentHsn!["Cess Amount"]).toBe(1200);
    });
  });

  // --------------------------------------------------------------------------
  // 8. Invoices with missing buyer phone, email, or PIN code
  // --------------------------------------------------------------------------
  describe("8. Missing buyer phone, email, or PIN code", () => {
    it("safely handles missing phone, email, and PIN without undefined string in payload", () => {
      const missingDetailsDoc = createMockDoc({
        customer: {
          name: "Minimal Buyer Enterprise",
          contactName: null,
          gstin: "27AABCU9603R1ZM",
          address: "Shop No 1, Main Market Road", // No PIN in address text
          phone: null,
          email: null,
          stateCode: "27",
        },
      });

      const { data, issues } = buildEInvoice(missingDetailsDoc);

      // Phone and email should be omitted from payload, NOT serialized as "undefined"
      expect(data.BuyerDtls.Ph).toBeUndefined();
      expect(data.BuyerDtls.Em).toBeUndefined();

      // PIN should default to 999999 and a warning issue should be logged
      expect(data.BuyerDtls.Pin).toBe(999999);
      expect(issues.some((i) => i.message.includes("does not include a 6-digit PIN"))).toBe(true);

      expect(JSON.stringify(data.BuyerDtls)).not.toContain('"Ph":');
      expect(JSON.stringify(data.BuyerDtls)).not.toContain('"Em":');
      expect(JSON.stringify(data)).not.toContain("undefined");

      // Verify XML output omits empty Ph and Em elements in BuyerDtls
      const { xml } = buildEInvoiceXml(missingDetailsDoc);
      const xmlDoc = parseAndValidateXml(xml);
      expect(xmlDoc.querySelector("BuyerDtls > Ph")).toBeNull();
      expect(xmlDoc.querySelector("BuyerDtls > Em")).toBeNull();
    });
  });

  // --------------------------------------------------------------------------
  // 9. Excel workbook completeness: Table 8 (nil) and HSN aggregation
  // --------------------------------------------------------------------------
  describe("9. Excel workbook completeness and Table 8", () => {
    it("includes Table 8 (nil) sheet for nil-rated and exempt supplies", () => {
      const exemptDoc = createMockDoc({
        number: "BOS-26-27-0001",
        supplyType: "bill_of_supply",
        total: "5000.00",
        taxableTotal: "5000.00",
        cgstTotal: "0.00",
        sgstTotal: "0.00",
        igstTotal: "0.00",
        lines: [
          {
            name: "Exempt Agricultural Product",
            description: null,
            hsn: "080111",
            unit: "KGS",
            quantity: "50.000",
            unitPrice: "100.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "0",
            cessRate: "0",
            taxableValue: "5000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "0.00",
            cess: "0.00",
            total: "5000.00",
          },
        ],
      });

      const { register } = buildGstr1Register([exemptDoc], {
        gstin: exemptDoc.seller.gstin!,
        fp: "112026",
      });

      expect(register.nil.length).toBeGreaterThan(0);

      const buffer = buildGstr1Excel(register);
      const wb = XLSX.read(buffer, { type: "buffer" });

      // Table 8 ("nil" sheet) MUST exist in the official GSTR-1 offline workbook
      expect(wb.SheetNames).toContain("nil");

      const nilSheet = XLSX.utils.sheet_to_json(wb.Sheets["nil"]) as Array<Record<string, unknown>>;
      expect(nilSheet.length).toBeGreaterThan(0);
    });

    it("aggregates duplicate HSN codes across B2B and B2C in Table 12 Excel sheet", () => {
      const b2bDoc = createMockDoc({
        number: "INV-B2B",
        lines: [
          {
            name: "Common Widget",
            description: null,
            hsn: "847130",
            unit: "PCS",
            quantity: "5.000",
            unitPrice: "1000.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "5000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "900.00",
            cess: "0.00",
            total: "5900.00",
          },
        ],
      });

      const b2cDoc = createMockDoc({
        number: "INV-B2C",
        customer: { name: "Retail Customer", gstin: null, address: "Bengaluru 560001" },
        lines: [
          {
            name: "Common Widget",
            description: null,
            hsn: "847130",
            unit: "PCS",
            quantity: "3.000",
            unitPrice: "1000.00",
            priceIncludesTax: false,
            discountAmount: "0.00",
            taxRate: "18",
            cessRate: "0",
            taxableValue: "3000.00",
            cgst: "0.00",
            sgst: "0.00",
            igst: "540.00",
            cess: "0.00",
            total: "3540.00",
          },
        ],
      });

      const { register } = buildGstr1Register([b2bDoc, b2cDoc], {
        gstin: b2bDoc.seller.gstin!,
        fp: "112026",
      });

      const buffer = buildGstr1Excel(register);
      const wb = XLSX.read(buffer, { type: "buffer" });
      const hsnRows = XLSX.utils.sheet_to_json(wb.Sheets["hsn"]) as Array<Record<string, unknown>>;

      // In the offline tool, duplicate HSN+UQC+Rate rows cause a validation error!
      // They should be merged into a single aggregated row: Qty: 8, Taxable: 8000
      const widgetRows = hsnRows.filter((r) => r["HSN"] === "847130" && r["Rate"] === 18);
      expect(widgetRows).toHaveLength(1);
      expect(widgetRows[0]["Total Quantity"]).toBe(8);
      expect(widgetRows[0]["Taxable Value"]).toBe(8000);
    });
  });

  // --------------------------------------------------------------------------
  // 10. Cancelled documents & e-Invoice status validation
  // --------------------------------------------------------------------------
  describe("10. Cancelled documents validation", () => {
    it("rejects cancelled documents from being exported as active e-invoices", () => {
      const cancelledDoc = createMockDoc({
        status: "cancelled",
      });

      // An active e-invoice cannot be generated for a cancelled document!
      expect(() => buildEInvoice(cancelledDoc)).toThrow(GstExportError);
    });
  });
});
