import { describe, expect, it } from "vitest";
import { computePurchase, isInterstatePurchase } from "@/lib/purchases/compute";
import { buildGstr3bInward, periodMonths, setOffItc, type PurchaseForReturn } from "@/lib/purchases/itc";
import { fpOf, purchaseBalance } from "@/lib/purchases/types";
import { purchaseInputSchema, purchasePaymentSchema } from "@/lib/purchases/validation";
import { buildGstr3b } from "@/lib/billing/gst-export/gstr3b";
import { buildGstr1Register } from "@/lib/billing/gst-export";

const OURS = "29AABCU9603R1ZJ"; // Karnataka
const SUPPLIER_MH = "27AAPFU0939F1ZV"; // Maharashtra

function bill(over: Partial<PurchaseForReturn> = {}): PurchaseForReturn {
  return {
    kind: "bill",
    status: "active",
    gstin: OURS,
    billDate: "2026-10-10",
    itcPeriod: "102026",
    reverseCharge: false,
    supplyType: "regular",
    itc: "eligible",
    taxableTotal: "1000.00",
    igstTotal: "180.00",
    cgstTotal: "0.00",
    sgstTotal: "0.00",
    cessTotal: "0.00",
    ...over,
  };
}

const OCT = { gstin: OURS, from: "2026-10-01", to: "2026-10-31", months: ["102026"] };

describe("purchase tax", () => {
  it("is IGST from another State, CGST + SGST within one, IGST on imports and SEZ", () => {
    expect(isInterstatePurchase("regular", { gstin: SUPPLIER_MH, stateCode: null }, "29")).toBe(true);
    expect(isInterstatePurchase("regular", { gstin: null, stateCode: "29" }, "29")).toBe(false);
    expect(isInterstatePurchase("import_goods", { gstin: null, stateCode: "29" }, "29")).toBe(true);
    expect(isInterstatePurchase("sez", { gstin: null, stateCode: "29" }, "29")).toBe(true);
  });

  const input = {
    supplyType: "regular" as const,
    vendor: { name: "S", gstin: null, stateCode: "29", address: null, phone: null },
    placeOfSupply: "29",
    reverseCharge: false,
    roundOff: false,
    lines: [
      {
        name: "Paper",
        hsn: "4802",
        unit: null,
        quantity: "10",
        unitPrice: "100",
        priceIncludesTax: false,
        discountPercent: "0",
        taxRate: "18",
        cessRate: "0",
      },
    ],
  };

  it("works out a bill as the supplier did", () => {
    const c = computePurchase(input);
    expect(c.totals).toMatchObject({ taxableTotal: "1000.00", cgstTotal: "90.00", sgstTotal: "90.00", igstTotal: "0.00", total: "1180.00" });
    expect(c.lines[0]).toMatchObject({ taxableValue: "1000.00", cgst: "90.00", total: "1180.00" });
  });

  it("leaves the tax out of what is owed to the supplier under reverse charge", () => {
    const c = computePurchase({ ...input, reverseCharge: true });
    expect(c.totals.total).toBe("1000.00");
    expect(c.totals.cgstTotal).toBe("90.00");
  });
});

describe("GSTR-3B from purchases", () => {
  it("puts ordinary ITC in 4(A)(5), imports and reverse charge in their own rows", () => {
    const r = buildGstr3bInward(
      [
        bill(),
        bill({ supplyType: "import_goods", igstTotal: "500.00" }),
        bill({ supplyType: "import_services", igstTotal: "90.00", taxableTotal: "500.00" }),
        bill({ reverseCharge: true, igstTotal: "0.00", cgstTotal: "25.00", sgstTotal: "25.00", taxableTotal: "1000.00" }),
      ],
      OCT
    );
    expect(r.itc.others.igst).toBe(18000);
    expect(r.itc.importGoods.igst).toBe(50000);
    expect(r.itc.importServices.igst).toBe(9000);
    expect(r.itc.reverseCharge).toMatchObject({ cgst: 2500, sgst: 2500 });
    expect(r.itc.net).toMatchObject({ igst: 18000 + 50000 + 9000, cgst: 2500, sgst: 2500 });
    // 3.1(d): domestic reverse charge and imports of services, not imports of goods.
    expect(r.inwardReverseCharge).toMatchObject({ taxable: 150000, igst: 9000, cgst: 2500, sgst: 2500 });
    expect(r.counted).toBe(4);
  });

  it("reports blocked credit in 4(A) and reverses it in 4(B)(1); leaves unclaimed bills out", () => {
    const r = buildGstr3bInward([bill(), bill({ itc: "blocked" }), bill({ itc: "not_claimed" })], OCT);
    expect(r.itc.available.igst).toBe(36000);
    expect(r.itc.reversed.igst).toBe(18000);
    expect(r.itc.net.igst).toBe(18000);
  });

  it("takes a supplier's credit note off, and adds a debit note", () => {
    const r = buildGstr3bInward(
      [bill(), bill({ kind: "credit_note", igstTotal: "18.00" }), bill({ kind: "debit_note", igstTotal: "9.00" })],
      OCT
    );
    expect(r.itc.net.igst).toBe(18000 - 1800 + 900);
  });

  it("counts a bill in the month its credit is claimed, its own GSTIN only, and saved bills only", () => {
    const r = buildGstr3bInward(
      [
        bill({ itcPeriod: "112026" }),
        bill({ gstin: "27AAPFU0939F1ZV" }),
        bill({ status: "cancelled" }),
        bill({ status: "draft" }),
        bill({ billDate: "2026-09-28", itcPeriod: "102026" }),
      ],
      OCT
    );
    expect(r.itc.net.igst).toBe(18000);
    expect(r.counted).toBe(1);
  });

  it("lists a quarter's months across the year end", () => {
    expect(periodMonths("2026-10-01", 3)).toEqual(["102026", "112026", "122026"]);
    expect(periodMonths("2027-01-01", 3)).toEqual(["012027", "022027", "032027"]);
    expect(fpOf("2026-10-31")).toBe("102026");
  });
});

describe("setting ITC off against the tax payable", () => {
  it("uses IGST credit first on IGST, then where central or State credit falls short", () => {
    const s = setOffItc({ igst: 1000, cgst: 500, sgst: 500, cess: 0 }, { igst: 1600, cgst: 200, sgst: 500, cess: 0 });
    // IGST 1000 paid; 600 left goes to CGST's shortfall (300) then the rest.
    expect(s.cash).toMatchObject({ igst: 0, cgst: 0, sgst: 0, total: 0 });
    expect(s.carryForward.sgst + s.carryForward.cgst + s.carryForward.igst).toBe(300);
    expect(s.used[0]).toEqual({ from: "igst", to: "igst", amount: 1000 });
  });

  it("never pays State tax with central credit, nor the other way", () => {
    const s = setOffItc({ igst: 0, cgst: 0, sgst: 900, cess: 0 }, { igst: 0, cgst: 900, sgst: 0, cess: 0 });
    expect(s.cash.sgst).toBe(900);
    expect(s.carryForward.cgst).toBe(900);
  });

  it("pays reverse-charge tax in cash, whatever credit there is", () => {
    const s = setOffItc({ igst: 0, cgst: 0, sgst: 0, cess: 0 }, { igst: 5000, cgst: 0, sgst: 0, cess: 0 }, { igst: 900, cgst: 0, sgst: 0, cess: 0 });
    expect(s.cash.igst).toBe(900);
    expect(s.carryForward.igst).toBe(5000);
  });

  it("feeds GSTR-3B's cash to pay", () => {
    const register = buildGstr1Register([], { gstin: OURS, fp: "102026" }).register;
    const inward = buildGstr3bInward([bill({ reverseCharge: true, igstTotal: "90.00", taxableTotal: "500.00" })], OCT);
    const g = buildGstr3b(register, inward);
    expect(g.outward.inwardReverseCharge.igst).toBe(9000);
    expect(g.setOff?.cash.total).toBe(9000);
    expect(g.inward?.itc.reverseCharge.igst).toBe(9000);
  });
});

describe("what a bill may be saved with", () => {
  const base = {
    vendor: { name: "Ravi Traders", gstin: SUPPLIER_MH, stateCode: "27" },
    billNumber: "RT/101",
    billDate: "2026-10-10",
    gstin: OURS,
    placeOfSupply: "29",
    lines: [{ name: "Paper", quantity: "10", unitPrice: "100", taxRate: "18" }],
  };

  it("accepts a plain bill, and fills the defaults", () => {
    const r = purchaseInputSchema.parse(base);
    expect(r).toMatchObject({ kind: "bill", status: "active", itc: "eligible", supplyType: "regular", roundOff: true });
  });

  it("checks the supplier's State against its GSTIN, the dates and the note's bill", () => {
    const msg = (over: object) => purchaseInputSchema.safeParse({ ...base, ...over }).error?.issues[0]?.message;
    expect(msg({ vendor: { ...base.vendor, stateCode: "29" } })).toMatch(/does not match/);
    expect(msg({ dueDate: "2026-10-01" })).toMatch(/due date/);
    expect(msg({ itcPeriod: "092026" })).toMatch(/before the bill/);
    expect(msg({ lines: [] })).toMatch(/at least one/);
    expect(msg({ vendor: { ...base.vendor, gstin: "27AAPFU0939F1ZA" } })).toBeTruthy();
  });

  it("checks a payment", () => {
    expect(purchasePaymentSchema.parse({ amount: "1,180", paidOn: "2026-10-20", mode: "upi" }).amount).toBe("1180");
    expect(purchasePaymentSchema.safeParse({ amount: "0", paidOn: "2026-10-20", mode: "upi" }).success).toBe(false);
    // Forms the tax maths reads as 0 but the database as a number: refused.
    for (const amount of ["1e6", ".5", "+5", "0x10", "-1"]) {
      expect(purchasePaymentSchema.safeParse({ amount, paidOn: "2026-10-20", mode: "upi" }).success, amount).toBe(false);
    }
  });

  it("works out what is left to pay on a bill, and nothing on a note", () => {
    expect(purchaseBalance({ kind: "bill", status: "active", total: "1180.00", amountPaid: "500.00" })).toBe(680);
    expect(purchaseBalance({ kind: "credit_note", status: "active", total: "100.00", amountPaid: "0" })).toBe(0);
  });
});

