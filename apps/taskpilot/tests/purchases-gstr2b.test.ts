import { describe, expect, it } from "vitest";
import {
  Gstr2ParseError,
  entryToPurchase,
  looseNumber,
  parseGstr2,
  portalDate,
  reconcile,
  strictNumber,
  type BookBill,
} from "@/lib/purchases/gstr2b";
import { computePurchase } from "@/lib/purchases/compute";
import { purchaseInputSchema } from "@/lib/purchases/validation";

const OURS = "29AABCU9603R1ZJ";
const MH = "27AAPFU0939F1ZV";

/** A GSTR-2B download, cut down to what is read. */
const TWO_B = {
  chksum: "x",
  data: {
    gstin: OURS,
    rtnprd: "102026",
    version: "1.0",
    gendt: "14-11-2026",
    docdata: {
      b2b: [
        {
          ctin: MH,
          trdnm: "Ravi Traders",
          supfildt: "11-11-2026",
          supprd: "102026",
          inv: [
            {
              inum: "RT/0012",
              typ: "R",
              dt: "05-10-2026",
              val: 1180,
              pos: "29",
              rev: "N",
              itcavl: "Y",
              rsn: "",
              items: [{ num: 1, rt: 18, txval: 1000, igst: 180, cgst: 0, sgst: 0, cess: 0 }],
            },
            {
              inum: "RT/0013",
              dt: "06-10-2026",
              val: 590,
              pos: "29",
              rev: "N",
              itcavl: "Y",
              items: [{ num: 1, rt: 18, txval: 500, igst: 90, cgst: 0, sgst: 0, cess: 0 }],
            },
            {
              inum: "RT/0014",
              dt: "07-10-2026",
              val: 2360,
              pos: "29",
              rev: "Y",
              itcavl: "N",
              rsn: "P",
              txval: 2000,
              igst: 360,
            },
          ],
        },
      ],
      cdnr: [
        {
          ctin: MH,
          trdnm: "Ravi Traders",
          nt: [
            {
              ntnum: "CN-5",
              typ: "C",
              dt: "20-10-2026",
              val: 118,
              pos: "29",
              rev: "N",
              itcavl: "Y",
              items: [{ rt: 18, txval: 100, igst: 18, cgst: 0, sgst: 0, cess: 0 }],
            },
          ],
        },
      ],
      impg: [{ refdt: "10-10-2026", portcode: "INBOM4", boenum: "1234567", boedt: "09-10-2026", txval: 10000, igst: 1800, cess: 0 }],
      ecom: [{ ctin: "x" }],
    },
  },
};

/** A GSTR-2A download. */
const TWO_A = {
  gstin: OURS,
  fp: "102026",
  b2b: [
    {
      ctin: MH,
      cfs: "Y",
      inv: [
        {
          inum: "RT/0012",
          idt: "05-10-2026",
          val: 1180,
          pos: "29",
          rchrg: "N",
          itms: [{ num: 1, itm_det: { rt: 18, txval: 1000, iamt: 180, camt: 0, samt: 0, csamt: 0 } }],
        },
      ],
    },
  ],
  cdn: [
    {
      ctin: MH,
      nt: [{ ntty: "D", nt_num: "DN-1", nt_dt: "21-10-2026", val: 59, itms: [{ itm_det: { rt: 18, txval: 50, iamt: 9 } }] }],
    },
  ],
};

function book(over: Partial<BookBill> = {}): BookBill {
  return {
    id: "b1",
    kind: "bill",
    billNumber: "RT/12",
    billDate: "2026-10-05",
    vendorGstin: MH,
    vendorName: "Ravi Traders",
    itcPeriod: "102026",
    taxable: 100000,
    igst: 18000,
    cgst: 0,
    sgst: 0,
    cess: 0,
    ...over,
  };
}

describe("reading the portal's files", () => {
  it("reads GSTR-2B: invoices, notes and imports, in paise", () => {
    const r = parseGstr2(TWO_B);
    expect(r).toMatchObject({ kind: "2B", gstin: OURS, period: "102026", generatedOn: "2026-11-14" });
    expect(r.entries).toHaveLength(5);
    const [a, , rcm, note, boe] = r.entries;
    expect(a).toMatchObject({ section: "b2b", kind: "bill", number: "RT/0012", date: "2026-10-05", taxable: 100000, igst: 18000, supplierName: "Ravi Traders", supplierFiledOn: "2026-11-11" });
    // Only totals on the invoice: one row, its rate worked out; ITC not available.
    expect(rcm).toMatchObject({ reverseCharge: true, itcAvailable: false, reason: "P", taxable: 200000, igst: 36000 });
    expect(rcm.rates[0].rate).toBe(18);
    expect(note).toMatchObject({ section: "cdnr", kind: "credit_note", number: "CN-5", igst: 1800 });
    expect(boe).toMatchObject({ section: "impg", supplierGstin: null, number: "1234567", date: "2026-10-09", igst: 180000 });
    expect(r.notes.join(" ")).toMatch(/ECOM/);
  });

  it("reads GSTR-2A, notes as credit or debit", () => {
    const r = parseGstr2(TWO_A);
    expect(r).toMatchObject({ kind: "2A", period: "102026" });
    expect(r.entries.map((e) => [e.kind, e.number, e.igst])).toEqual([
      ["bill", "RT/0012", 18000],
      ["debit_note", "DN-1", 900],
    ]);
  });

  it("says plainly when a file is not one", () => {
    expect(() => parseGstr2([])).toThrow(Gstr2ParseError);
    expect(() => parseGstr2({ hello: 1 })).toThrow(/not a GSTR-2B/);
    expect(() => parseGstr2({ data: { docdata: {} } })).toThrow(/return period/);
    expect(portalDate("05-10-2026")).toBe("2026-10-05");
    expect(portalDate("junk")).toBe("");
  });
});

describe("matching against the books", () => {
  const parsed = parseGstr2(TWO_B);

  it("matches by GSTIN and number, ignoring punctuation and leading zeros", () => {
    expect(strictNumber("RT/0012")).toBe("RT0012");
    expect(looseNumber("RT/0012")).toBe("RT12");
    expect(looseNumber("INV-007-A")).toBe("INV7A");
    const r = reconcile(parsed, [book()], ["102026"]);
    const row = r.rows.find((x) => x.entry?.number === "RT/0012")!;
    expect(row.status).toBe("matched");
    expect(row.bill?.id).toBe("b1");
  });

  it("flags amounts and dates that differ beyond a rupee, but not rounding", () => {
    const r = reconcile(
      parsed,
      [book({ igst: 18050 }), book({ id: "b2", billNumber: "RT/0013", billDate: "2026-10-07", taxable: 50000, igst: 9000 })],
      ["102026"]
    );
    expect(r.rows.find((x) => x.entry?.number === "RT/0012")!.status).toBe("matched");
    const late = r.rows.find((x) => x.entry?.number === "RT/0013")!;
    expect(late.status).toBe("mismatch");
    expect(late.differences[0]).toMatch(/Date: 06-10-2026 in 2B, 07-10-2026 in books/);
  });

  it("lists what is only in 2B, and bills claimed this month the supplier has not filed", () => {
    const r = reconcile(
      parsed,
      [book(), book({ id: "b9", billNumber: "XYZ-1", vendorGstin: "29AAACY1234K1Z7" }), book({ id: "old", billNumber: "OLD-1", itcPeriod: "092026" })],
      ["102026"]
    );
    expect(r.summary.matched.count).toBe(1);
    expect(r.summary.only_2b.count).toBe(4);
    expect(r.rows.filter((x) => x.status === "only_books").map((x) => x.bill?.id)).toEqual(["b9"]);
    // A credit note takes tax off the total.
    expect(r.summary.only_2b.tax).toBe(9000 + 36000 - 1800 + 180000);
  });

  it("does not match the same bill twice", () => {
    const twice = { ...parsed, entries: [parsed.entries[0], { ...parsed.entries[0], key: "dup" }] };
    const r = reconcile(twice, [book()], ["102026"]);
    expect(r.rows.map((x) => x.status)).toEqual(["matched", "only_2b"]);
  });
});

describe("importing a 2B entry as a purchase bill", () => {
  const parsed = parseGstr2(TWO_B);
  const as = (i: number) =>
    purchaseInputSchema.parse(entryToPurchase(parsed.entries[i], { ourGstin: OURS, period: "102026", vendorId: null }));

  it("saves a bill whose tax works out as the supplier filed it", () => {
    const input = as(0);
    expect(input).toMatchObject({ kind: "bill", billNumber: "RT/0012", billDate: "2026-10-05", itcPeriod: "102026", itc: "eligible" });
    const c = computePurchase(input);
    expect(c.totals).toMatchObject({ taxableTotal: "1000.00", igstTotal: "180.00", total: "1180.00" });
  });

  it("keeps reverse charge, leaves out credit the portal says is not available, and reads imports", () => {
    expect(as(2)).toMatchObject({ reverseCharge: true, itc: "not_claimed" });
    expect(as(3)).toMatchObject({ kind: "credit_note", adjustsBillId: null });
    const boe = as(4);
    expect(boe).toMatchObject({ supplyType: "import_goods", placeOfSupply: "29" });
    expect(computePurchase(boe).totals.igstTotal).toBe("1800.00");
  });
});

describe("review fixes", () => {
  const file = (docdata: Record<string, unknown>) => ({ data: { gstin: OURS, rtnprd: "102026", docdata } });
  const save = (e: ReturnType<typeof parseGstr2>["entries"][number]) =>
    purchaseInputSchema.parse(entryToPurchase(e, { ourGstin: OURS, period: "102026", vendorId: null }));

  it("reads IMPGSEZ bills of entry under their SEZ unit, as imports of goods", () => {
    const r = parseGstr2(
      file({ impgsez: [{ ctin: "29AAACS1234F1ZO", trdnm: "SEZ Unit", boe: [{ boenum: "77", boedt: "09-10-2026", txval: 1000, igst: 180, cess: 0 }] }] })
    );
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ section: "impgsez", supplierGstin: "29AAACS1234F1ZO", number: "77" });
    expect(save(r.entries[0]).supplyType).toBe("import_goods");
  });

  it("keeps an SEZ unit's invoice as IGST even in our own State", () => {
    const r = parseGstr2(
      file({
        b2b: [{ ctin: "29AAACS1234F1ZO", inv: [{ inum: "S1", typ: "SEZWP", dt: "05-10-2026", val: 1180, pos: "29", rev: "N", itcavl: "Y", items: [{ rt: 18, txval: 1000, igst: 180 }] }] }],
      })
    );
    const input = save(r.entries[0]);
    expect(input.supplyType).toBe("sez");
    expect(computePurchase(input).totals).toMatchObject({ igstTotal: "180.00", cgstTotal: "0.00" });
  });

  it("saves exactly the filed tax on a mixed-rate bill of entry and on per-quantity cess", () => {
    // ₹1,00,000 at 5% and ₹50,000 at 18%: IGST ₹14,000 in total.
    const r = parseGstr2(file({ impg: [{ boenum: "88", boedt: "09-10-2026", txval: 150000, igst: 14000, cess: 0 }] }));
    const c = computePurchase(save(r.entries[0]));
    expect(c.totals).toMatchObject({ taxableTotal: "150000.00", igstTotal: "14000.00" });
    const cess = parseGstr2(
      file({ b2b: [{ ctin: MH, inv: [{ inum: "C1", dt: "05-10-2026", val: 1, pos: "29", rev: "N", itcavl: "Y", items: [{ rt: 28, txval: 1000000, igst: 280000, cess: 123456.78 }] }] }] })
    );
    const t = computePurchase(save(cess.entries[0])).totals;
    expect(Math.abs(Number(t.cessTotal) - 123456.78)).toBeLessThanOrEqual(0.02);
    expect(t.igstTotal).toBe("280000.00");
  });

  it("matches an amendment to the bill under its original number, never offering it again", () => {
    const r = parseGstr2(
      file({ b2ba: [{ ctin: MH, inv: [{ oinum: "OLD-1", oidt: "05-09-2026", inum: "NEW-1", dt: "05-10-2026", val: 1180, pos: "29", rev: "N", itcavl: "Y", items: [{ rt: 18, txval: 1000, igst: 180 }] }] }] })
    );
    const m = reconcile(r, [book({ billNumber: "OLD-1", billDate: "2026-10-05", itcPeriod: "092026" })], ["102026"]);
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0].status).toBe("mismatch");
    expect(m.rows[0].differences[0]).toMatch(/OLD-1 is now NEW-1/);
  });

  it("does not show import IGST as owed to the supplier", () => {
    const c = computePurchase({
      supplyType: "import_services",
      vendor: { name: "Abroad", gstin: null, stateCode: null },
      placeOfSupply: "29",
      reverseCharge: false,
      roundOff: false,
      lines: [{ name: "SaaS", hsn: null, unit: null, quantity: "1", unitPrice: "83000", priceIncludesTax: false, discountPercent: "0", taxRate: "18", cessRate: "0" }],
    } as Parameters<typeof computePurchase>[0]);
    expect(c.totals).toMatchObject({ igstTotal: "14940.00", total: "83000.00" });
  });
});
