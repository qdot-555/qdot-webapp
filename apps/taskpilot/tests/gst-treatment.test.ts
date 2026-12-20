import { describe, expect, it } from "vitest";
import { buildEInvoice, buildGstr1Register, type ExportDocument } from "@/lib/billing/gst-export";
import { buildGstr3b } from "@/lib/billing/gst-export/gstr3b";
import { billingLineSchema } from "@/lib/billing/validation";

const SELLER = "29AABCS1429B1ZQ";

type Line = ExportDocument["lines"][number];
const line = (over: Partial<Line>): Line => ({
  name: "Item",
  description: null,
  hsn: "100610",
  unit: "KGS",
  quantity: "1.000",
  unitPrice: "1000.00",
  priceIncludesTax: false,
  discountAmount: "0.00",
  taxRate: "0",
  cessRate: "0",
  taxableValue: "1000.00",
  cgst: "0.00",
  sgst: "0.00",
  igst: "0.00",
  cess: "0.00",
  total: "1000.00",
  gstTreatment: null,
  ...over,
});

function invoice(lines: Line[], over: Partial<ExportDocument> = {}): ExportDocument {
  const taxable = lines.reduce((s, l) => s + Number(l.taxableValue), 0);
  const igst = lines.reduce((s, l) => s + Number(l.igst), 0);
  return {
    id: "00000000-0000-4000-8000-000000000001",
    docType: "invoice",
    status: "active",
    number: "INV/26-27/0001",
    fy: "2026-27",
    sequence: 1,
    prefixId: "INV",
    suffixId: null,
    issueDate: "2026-10-11",
    customer: { name: "Buyer", gstin: "27AABCU9603R1ZN", stateCode: "27" },
    seller: { name: "Seller", gstin: SELLER, stateCode: "29" },
    placeOfSupply: "27",
    isInterstate: true,
    supplyType: "tax_invoice",
    total: (taxable + igst).toFixed(2),
    roundOff: "0.00",
    taxableTotal: taxable.toFixed(2),
    cgstTotal: "0.00",
    sgstTotal: "0.00",
    igstTotal: igst.toFixed(2),
    cessTotal: "0.00",
    amountPaid: "0.00",
    notes: null,
    shipTo: null,
    transport: null,
    charges: [],
    lines,
    adjusts: null,
    ...over,
  };
}

const register = (docs: ExportDocument[]) =>
  buildGstr1Register(docs, { gstin: SELLER, from: "2026-10-01", to: "2026-10-31", fp: "102026" }).register;

describe("GST treatment per line", () => {
  it("splits table 8 into nil-rated, exempt and non-GST, and 3B into 3.1(c) and 3.1(e)", () => {
    const r = register([
      invoice([
        line({ name: "Taxed", taxRate: "18", taxableValue: "1000.00", igst: "180.00", total: "1180.00", hsn: "847130" }),
        line({ name: "Rice", taxableValue: "200.00", total: "200.00" }),
        line({ name: "Tuition", gstTreatment: "exempt", taxableValue: "300.00", total: "300.00", hsn: "999293" }),
        line({ name: "Diesel", gstTreatment: "non_gst", taxableValue: "400.00", total: "400.00", hsn: "271019" }),
      ]),
    ]);
    expect(r.nil).toEqual([{ splyTy: "INTRB2B", nil: 20000, exempt: 30000, nonGst: 40000 }]);
    const b = buildGstr3b(r);
    expect(b.outward.nilExempt).toBe(50000);
    expect(b.outward.nonGst).toBe(40000);
    expect(b.outward.taxable.taxable).toBe(100000);
  });

  it("on a bill of supply, a line's own treatment wins over 'exempt'", () => {
    const r = register([
      invoice([line({ name: "Book" }), line({ name: "Petrol", gstTreatment: "non_gst", taxableValue: "500.00", total: "500.00", hsn: "271012" })], {
        supplyType: "bill_of_supply",
        igstTotal: "0.00",
      }),
    ]);
    expect(r.nil[0]).toMatchObject({ exempt: 100000, nonGst: 50000, nil: 0 });
  });

  it("warns that a non-GST line is outside e-invoicing", () => {
    const doc = invoice([
      line({ name: "Taxed", taxRate: "18", taxableValue: "1000.00", igst: "180.00", total: "1180.00", hsn: "847130" }),
      line({ name: "Diesel", gstTreatment: "non_gst", taxableValue: "400.00", total: "400.00", hsn: "271019" }),
    ]);
    const msgs = buildEInvoice(doc).issues.map((i) => i.message).join(" ");
    expect(msgs).toMatch(/"Diesel" is a non-GST supply, outside e-invoicing/);
  });

  it("a nil-rated, exempt or non-GST line is saved with no GST, whatever rate was sent", () => {
    const base = {
      name: "Diesel",
      quantity: "1",
      unitPrice: "100",
      priceIncludesTax: false,
      discountPercent: "0",
      taxRate: "18",
      cessRate: "5",
      customFields: {},
    };
    expect(billingLineSchema.parse({ ...base, gstTreatment: "non_gst" })).toMatchObject({ taxRate: "0", cessRate: "0" });
    expect(billingLineSchema.parse(base)).toMatchObject({ taxRate: "18", gstTreatment: null });
    expect(billingLineSchema.parse({ ...base, taxRate: "0", gstTreatment: "taxable" })).toMatchObject({ taxRate: "0", gstTreatment: null });
    expect(billingLineSchema.parse({ ...base, gstTreatment: "taxable" })).toMatchObject({ taxRate: "18", gstTreatment: "taxable" });
  });
});
