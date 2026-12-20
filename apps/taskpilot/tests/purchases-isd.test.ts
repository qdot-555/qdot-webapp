import { describe, expect, it } from "vitest";
import { computePurchase } from "@/lib/purchases/compute";
import { entryToPurchase, parseGstr2, type Gstr2Entry } from "@/lib/purchases/gstr2b";
import { buildGstr3bInward, type PurchaseForReturn } from "@/lib/purchases/itc";
import { purchaseInputSchema } from "@/lib/purchases/validation";

const OURS = "29AABCU9603R1ZJ";
const ISD = "29AAPFU0939F1ZR";
const OCT = { gstin: OURS, from: "2026-10-01", to: "2026-10-31", months: ["102026"] };

const isdBill = (over: Partial<PurchaseForReturn> = {}): PurchaseForReturn => ({
  kind: "bill",
  status: "active",
  gstin: OURS,
  billDate: "2026-10-05",
  itcPeriod: "102026",
  reverseCharge: false,
  supplyType: "isd",
  itc: "eligible",
  taxableTotal: "0.00",
  igstTotal: "0.00",
  cgstTotal: "450.00",
  sgstTotal: "450.00",
  cessTotal: "0.00",
  ...over,
});

const input = {
  supplyType: "isd" as const,
  vendor: { name: "Head office (ISD)", gstin: ISD, stateCode: "29" },
  billNumber: "ISD/12",
  billDate: "2026-10-05",
  gstin: OURS,
  placeOfSupply: "29",
  lines: [{ name: "Rent distributed", quantity: "1", unitPrice: "0", taxRate: "0", cgst: "450", sgst: "450" }],
};

describe("ISD credit", () => {
  it("keeps the tax as distributed, with no taxable value and nothing payable", () => {
    const parsed = purchaseInputSchema.parse(input);
    const c = computePurchase(parsed);
    expect(c.totals).toMatchObject({ taxableTotal: "0.00", cgstTotal: "450.00", sgstTotal: "450.00", igstTotal: "0.00", total: "0.00" });
  });

  it("needs the tax, and IGST or CGST + SGST on a line, never under reverse charge", () => {
    const msg = (over: object) => purchaseInputSchema.safeParse({ ...input, ...over }).error?.issues[0]?.message;
    expect(msg({ lines: [{ name: "x", quantity: "1", unitPrice: "0", taxRate: "0" }] })).toMatch(/tax the ISD/);
    expect(msg({ lines: [{ ...input.lines[0], igst: "10" }] })).toMatch(/either IGST/);
    expect(msg({ reverseCharge: true })).toMatch(/reverse charge/);
  });

  it("goes to GSTR-3B 4(A)(4), and an ISD credit note takes it back", () => {
    const r = buildGstr3bInward([isdBill(), isdBill({ kind: "credit_note", cgstTotal: "50.00", sgstTotal: "50.00" })], OCT);
    expect(r.itc.isd).toEqual({ igst: 0, cgst: 40000, sgst: 40000, cess: 0 });
    expect(r.itc.others.cgst).toBe(0);
    expect(r.itc.available.cgst).toBe(40000);
    expect(r.inwardReverseCharge.taxable).toBe(0);
  });

  it("reads ISD documents from GSTR-2B and imports them as ISD credit", () => {
    const parsed = parseGstr2({
      data: {
        gstin: OURS,
        rtnprd: "102026",
        docdata: {
          isd: [
            {
              ctin: ISD,
              trdnm: "Head office",
              doclist: [
                { doctyp: "I", docnum: "ISD/12", docdt: "05-10-2026", igst: 0, cgst: 450, sgst: 450, cess: 0, itcelg: "Y" },
                { doctyp: "C", docnum: "ISDC/3", docdt: "06-10-2026", igst: 100, cgst: 0, sgst: 0, cess: 0, itcelg: "Y" },
              ],
            },
          ],
        },
      },
    });
    expect(parsed.notes).toEqual([]);
    expect(parsed.entries.map((e) => [e.section, e.kind, e.number, e.taxable, e.cgst, e.igst])).toEqual([
      ["isd", "bill", "ISD/12", 0, 45000, 0],
      ["isd", "credit_note", "ISDC/3", 0, 0, 10000],
    ]);
    const raw = entryToPurchase(parsed.entries[0], { ourGstin: OURS, period: "102026", vendorId: null });
    const saved = purchaseInputSchema.parse(raw);
    expect(saved.supplyType).toBe("isd");
    expect(computePurchase(saved).totals).toMatchObject({ cgstTotal: "450.00", sgstTotal: "450.00", total: "0.00" });
  });
});

describe("GSTR-3B table 5: exempt, nil-rated and non-GST purchases", () => {
  const regular = (over: Partial<PurchaseForReturn>): PurchaseForReturn =>
    isdBill({ supplyType: "regular", cgstTotal: "0.00", sgstTotal: "0.00", taxableTotal: "0.00", ...over });

  it("splits by inter- and intra-State, by bill date, from bills in India only", () => {
    const r = buildGstr3bInward(
      [
        regular({ isInterstate: false, nilExemptValue: "2000.00", nonGstValue: "4600.00" }),
        regular({ isInterstate: true, nilExemptValue: "1000.00" }),
        regular({ kind: "credit_note", isInterstate: false, nilExemptValue: "500.00" }),
        // Dated before the period: not in this return's table 5.
        regular({ billDate: "2026-09-30", isInterstate: false, nonGstValue: "9999.00" }),
        // Imports and ISD credit are not inward supplies for table 5.
        regular({ supplyType: "import_goods", isInterstate: true, nilExemptValue: "7000.00" }),
        isdBill({ isInterstate: false, nilExemptValue: "100.00" }),
      ],
      OCT
    );
    expect(r.exemptInward).toEqual({ nilExempt: { inter: 100000, intra: 150000 }, nonGst: { inter: 0, intra: 460000 } });
  });

  it("a nil-rated, exempt or non-GST purchase line carries no GST", () => {
    const line = { name: "Diesel", quantity: "10", unitPrice: "92", taxRate: "18", cessRate: "5" };
    const parsed = purchaseInputSchema.parse({ ...input, supplyType: "regular", lines: [{ ...line, gstTreatment: "non_gst" }] });
    expect(parsed.lines[0]).toMatchObject({ taxRate: "0", cessRate: "0", gstTreatment: "non_gst" });
    const c = computePurchase(parsed);
    expect(c.lines[0]).toMatchObject({ taxableValue: "920.00", igst: "0.00", cgst: "0.00", gstTreatment: "non_gst" });
  });
});

describe("GSTR-2B ISD document with IGST and CGST/SGST", () => {
  it("comes in as two lines, one per kind of tax, and is local", () => {
    const e = {
      section: "isd", kind: "bill", supplierGstin: ISD, supplierName: "Head office", number: "ISD/99", date: "2026-11-30",
      taxable: 0, igst: 100000, cgst: 50000, sgst: 50000, cess: 0, itcAvailable: true, reverseCharge: false,
    } as unknown as Gstr2Entry;
    const raw = entryToPurchase(e, { ourGstin: OURS, period: "112026", vendorId: null });
    expect(raw.lines).toHaveLength(2);
    const parsed = purchaseInputSchema.parse(raw);
    const c = computePurchase(parsed);
    expect(c.totals).toMatchObject({ igstTotal: "1000.00", cgstTotal: "500.00", sgstTotal: "500.00" });
    expect(c.isInterstate).toBe(false);
  });
});
