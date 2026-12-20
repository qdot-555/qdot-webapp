import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const fake = vi.hoisted(() => ({ loadPeriodDocuments: vi.fn(), loadCompany: vi.fn(), renderPdf: vi.fn(), purchases: vi.fn() }));

vi.mock("@/lib/billing/server", async () => {
  const { NextResponse } = await import("next/server");
  return {
    billingError: (error: string, status: number) => NextResponse.json({ ok: false, error }, { status }),
    billingFailure: (_e: unknown, what: string) => NextResponse.json({ ok: false, error: `Could not ${what}` }, { status: 500 }),
    requireBillingContext: async () => ({
      ctx: { userId: "u1", orgId: "org-1", workspaceId: "ws-1", canEdit: false, canManage: false },
    }),
  };
});

vi.mock("@/lib/billing/company", () => ({ loadCompany: fake.loadCompany }));
vi.mock("@/lib/billing/gst-export/period-server", () => ({ loadPeriodDocuments: fake.loadPeriodDocuments }));
// No purchases unless a test gives some: 3B's table 4 and 3.1(d) stay at zero (see tests/purchases.test.ts).
vi.mock("@/lib/purchases/server", () => ({ loadPurchasesForReturn: fake.purchases }));
vi.mock("@/lib/billing/pdf", () => {
  class PdfUnavailableError extends Error {}
  return { PdfUnavailableError, renderPdf: fake.renderPdf };
});

import { GET } from "@/app/api/billing/gst-returns/gstr1/route";
import { GET as GET3B } from "@/app/api/billing/gst-returns/gstr3b/route";
import { buildGstr3b } from "@/lib/billing/gst-export/gstr3b";
import { defaultPeriod, fyStartOf } from "@/components/billing/gst-returns/GstReturns";
import { gstr7DueDate, longDate } from "@/lib/billing/tds";
import { buildGstr1Register, type ExportDocument } from "@/lib/billing/gst-export";
import {
  gstr1FileBase,
  gstr1Summary,
  periodChoices,
  periodFolderName,
  periodLabel,
  periodTag,
  periodZipName,
} from "@/lib/billing/gst-export/summary";
import { billFileNames, istStamp } from "@/lib/billing/gst-export/period-zip";
import { PdfUnavailableError } from "@/lib/billing/pdf";
import { readZip } from "./helpers/read-zip";

const SELLER = "29AABCS1429B1ZQ";
const OTHER = "27AABCS1429B1ZU";

function doc(n: number, over: Partial<ExportDocument> = {}): ExportDocument {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    docType: "invoice",
    status: "active",
    number: `INV/26-27/000${n}`,
    fy: "2026-27",
    sequence: n,
    prefixId: "INV",
    suffixId: null,
    issueDate: `2026-10-${String(n + 10).padStart(2, "0")}`,
    customer: { name: `Customer ${n}`, gstin: "27AABCU9603R1ZN", stateCode: "27" },
    seller: { name: "Seller", gstin: SELLER, stateCode: "29" },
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
    ...over,
  };
}

/** An intra-State sale to an unregistered buyer: B2CS. */
const b2c = (n: number) =>
  doc(n, {
    customer: { name: `Walk-in ${n}`, gstin: null, stateCode: "29" },
    placeOfSupply: "29",
    isInterstate: false,
    igstTotal: "0.00",
    cgstTotal: "90.00",
    sgstTotal: "90.00",
    lines: [{ ...doc(n).lines[0], igst: "0.00", cgst: "90.00", sgst: "90.00" }],
  });

const creditNote = doc(4, {
  docType: "credit_note",
  number: "CN/26-27/0001",
  prefixId: "CN",
  total: "118.00",
  taxableTotal: "100.00",
  igstTotal: "18.00",
  lines: [{ ...doc(4).lines[0], unitPrice: "100.00", taxableValue: "100.00", igst: "18.00", total: "118.00" }],
  adjusts: { number: "INV/26-27/0001", issueDate: "2026-10-11", total: "1180.00", supplyType: "tax_invoice", isInterstate: true },
});

const get = (query: string) => GET(new NextRequest(`http://localhost/api/billing/gst-returns/gstr1?${query}`));

beforeEach(() => {
  fake.loadCompany.mockReset().mockResolvedValue({ registrations: [{ id: null, gstin: SELLER }] });
  fake.loadPeriodDocuments.mockReset().mockResolvedValue([doc(1), doc(2), b2c(3), creditNote]);
  fake.renderPdf.mockReset().mockImplementation(async ({ path }: { path: string }) => new TextEncoder().encode(`%PDF ${path}`));
  fake.purchases.mockReset().mockResolvedValue([]);
});

describe("GSTR-3B on the returns screen", () => {
  it("has the credit from purchase bills, as the Excel and PDF do", async () => {
    fake.purchases.mockResolvedValue([
      {
        kind: "bill",
        status: "active",
        gstin: SELLER,
        billDate: "2026-10-05",
        itcPeriod: "102026",
        reverseCharge: false,
        supplyType: "regular",
        itc: "eligible",
        taxableTotal: "500.00",
        igstTotal: "90.00",
        cgstTotal: "0.00",
        sgstTotal: "0.00",
        cessTotal: "0.00",
      },
    ]);
    const body = await (await get("period=2026-10&months=1")).json();
    expect(fake.purchases).toHaveBeenCalledWith("ws-1", expect.objectContaining({ from: "2026-10-01" }), ["102026"]);
    expect(body.gstr3b.inward.itc.others.igst).toBe(9000);
    expect(body.gstr3b.inward.itc.net.igst).toBe(9000);
  });
});

describe("GSTR-1 for a month", () => {
  it("reads the whole month, not one document", async () => {
    const res = await get("period=2026-10&months=1");
    expect(res.status).toBe(200);
    expect(fake.loadPeriodDocuments).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: "ws-1" }), "2026-10-01", "2026-10-31");

    const body = await res.json();
    expect(body.gstin).toBe(SELLER);
    expect(body.period).toMatchObject({ fp: "102026", from: "2026-10-01", to: "2026-10-31" });
    expect(body.documents).toHaveLength(4);
    const rows = Object.fromEntries(body.summary.rows.map((r: { key: string }) => [r.key, r]));
    expect(rows.b2b).toMatchObject({ count: 2, taxable: 200000, igst: 36000 });
    expect(rows.b2cs).toMatchObject({ count: 1, taxable: 100000, cgst: 9000, sgst: 9000 });
    // The credit note takes its value off.
    expect(rows.cdnr).toMatchObject({ count: 1, taxable: -10000, igst: -1800 });
    expect(body.summary.liability).toMatchObject({ taxable: 290000, igst: 34200, cgst: 9000, sgst: 9000, total: 52200 });
    expect(body.summary.documents).toEqual({ issued: 4, cancelled: 0 });
  });

  it("downloads one GSTR-1 JSON for the month with every document in it", async () => {
    const res = await get("period=2026-10&months=1&format=json");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${SELLER}_GSTR1_OCT-2026.json"`);
    const body = await res.json();
    expect(body.fp).toBe("102026");
    expect(body.b2b[0].inv).toHaveLength(2);
    expect(body.b2cs).toHaveLength(1);
    expect(body.cdnr[0].nt).toHaveLength(1);
  });

  it("downloads the offline tool's Excel for the month", async () => {
    const res = await get("period=2026-10&months=1&format=excel");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${SELLER}_GSTR1_OCT-2026.xlsx"`);
  });

  it("zips the month's folder as the accountant keeps it: working sheets on top, the JSON and bills in GST/", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-03T10:45:00Z")); // 16:15 in India
    fake.loadPeriodDocuments.mockResolvedValue([doc(1), doc(2, { status: "cancelled" }), b2c(3), creditNote]);
    const res = await get("period=2026-10&months=1&format=zip").finally(() => vi.useRealTimers());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    // October is the seventh month of the financial year.
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="7.October-26.zip"`);

    const files = readZip(new Uint8Array(await res.arrayBuffer()));
    const jsonName = `GST/${SELLER}_GSTR1_OCT-2026_03112026161500.json`;
    expect([...files.keys()]).toEqual([
      "GST working sheet-Oct-26.xlsx",
      "GSTR-3B summary-Oct-26.xlsx",
      jsonName,
      "GST/Bill-1.pdf",
      "GST/Bill-3.pdf",
      "GST/Credit note-4.pdf",
    ]);
    const json = JSON.parse(files.get(jsonName)!.toString());
    expect(json.fp).toBe("102026");
    expect(json.b2b[0].inv).toHaveLength(1);
    // The xlsx is itself a zip.
    expect(files.get("GST working sheet-Oct-26.xlsx")!.subarray(0, 2).toString()).toBe("PK");
    // Each bill is printed as the caller, from the app's own print page.
    expect(fake.renderPdf).toHaveBeenCalledTimes(3);
    expect(fake.renderPdf).toHaveBeenCalledWith(expect.objectContaining({ path: `/print/billing/${doc(1).id}`, workspaceId: "ws-1" }));
    expect(files.get("GST/Bill-1.pdf")!.toString()).toBe(`%PDF /print/billing/${doc(1).id}`);
  });

  it("still zips the return, and says why, when the bills cannot be printed", async () => {
    fake.renderPdf.mockRejectedValue(new PdfUnavailableError("No Chrome or Edge was found"));
    const files = readZip(new Uint8Array(await (await get("period=2026-10&months=1&format=zip")).arrayBuffer()));
    expect([...files.keys()].map((k) => k.replace(/_\d{14}\.json$/, ".json"))).toEqual([
      "GST working sheet-Oct-26.xlsx",
      "GSTR-3B summary-Oct-26.xlsx",
      `GST/${SELLER}_GSTR1_OCT-2026.json`,
      "Read me.txt",
    ]);
    expect(files.get("Read me.txt")!.toString()).toMatch(/No Chrome or Edge/);
  });

  it("names the one bill that failed and keeps the rest", async () => {
    fake.renderPdf.mockImplementation(async ({ path }: { path: string }) => {
      if (path.endsWith(doc(1).id)) throw new Error("timeout");
      return new Uint8Array([37, 80, 68, 70]);
    });
    const files = readZip(new Uint8Array(await (await get("period=2026-10&months=1&format=zip")).arrayBuffer()));
    expect(files.has("GST/Bill-1.pdf")).toBe(false);
    expect(files.has("GST/Bill-2.pdf")).toBe(true);
    expect(files.get("Read me.txt")!.toString()).toMatch(/INV\/26-27\/0001: the PDF could not be made/);
  });

  it("covers a whole quarter for QRMP, filed under its last month", async () => {
    const res = await get("period=2026-10&months=3");
    expect(fake.loadPeriodDocuments).toHaveBeenCalledWith(expect.anything(), "2026-10-01", "2026-12-31");
    expect((await res.json()).period.fp).toBe("122026");
    const zip = await get("period=2026-10&months=3&format=zip");
    expect(zip.headers.get("content-disposition")).toBe(`attachment; filename="Q3.October-December-26.zip"`);
    expect((await get("period=2026-11&months=3")).status).toBe(400);
  });

  it("refuses a period that is not a month", async () => {
    expect((await get("period=2026-13&months=1")).status).toBe(400);
    expect((await get("period=oct&months=1")).status).toBe(400);
    expect((await get("period=2026-10&format=pdf")).status).toBe(400);
  });

  it("keeps each GSTIN's documents to its own return", async () => {
    fake.loadPeriodDocuments.mockResolvedValue([doc(1), doc(2, { seller: { name: "Branch", gstin: OTHER, stateCode: "27" } })]);
    const body = await (await get("period=2026-10&months=1")).json();
    expect(body.gstins).toEqual([SELLER, OTHER]);
    expect(body.documents.map((d: { number: string }) => d.number)).toEqual(["INV/26-27/0001"]);
    expect(body.issues.some((i: { message: string }) => /another GSTIN/.test(i.message))).toBe(true);

    const other = await (await get(`period=2026-10&months=1&gstin=${OTHER}`)).json();
    expect(other.gstin).toBe(OTHER);
    expect(other.documents.map((d: { number: string }) => d.number)).toEqual(["INV/26-27/0002"]);
  });

  it("counts cancelled invoices under documents issued only", async () => {
    fake.loadPeriodDocuments.mockResolvedValue([doc(1), doc(2, { status: "cancelled" })]);
    const body = await (await get("period=2026-10&months=1")).json();
    expect(body.summary.rows.find((r: { key: string }) => r.key === "b2b").count).toBe(1);
    expect(body.summary.documents).toEqual({ issued: 2, cancelled: 1 });
  });

  it("says so when there is no GSTIN to file under", async () => {
    fake.loadCompany.mockResolvedValue({ registrations: [{ id: null, gstin: null }] });
    fake.loadPeriodDocuments.mockResolvedValue([]);
    const res = await get("period=2026-10&months=1");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/no GSTIN/);
  });
});

describe("GSTR-1 periods", () => {
  it("names files the way the GST offline tool does", () => {
    expect(periodTag("102026", 1)).toBe("OCT-2026");
    expect(periodTag("122026", 3)).toBe("OCT-DEC-2026");
    expect(periodTag("032027", 3)).toBe("JAN-MAR-2027");
    expect(periodTag("062026", 3)).toBe("APR-JUN-2026");
    expect(gstr1FileBase(SELLER, "102026", 1)).toBe(`${SELLER}_GSTR1_OCT-2026`);
  });

  it("labels months and quarters", () => {
    expect(periodLabel("2026-10", 1)).toBe("Oct 2026");
    expect(periodLabel("2026-10", 3)).toBe("Oct–Dec 2026");
    expect(periodLabel("2027-01", 3)).toBe("Jan–Mar 2027");
  });

  it("lists the months and quarters of a financial year up to today, newest first", () => {
    expect(periodChoices(2026, "2026-11-28", 1)).toEqual([
      "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06", "2026-05", "2026-04",
    ]);
    expect(periodChoices(2026, "2026-11-28", 3)).toEqual(["2026-10", "2026-07", "2026-04"]);
    expect(periodChoices(2025, "2026-11-28", 3)).toEqual(["2026-01", "2025-10", "2025-07", "2025-04"]);
  });

  it("opens on the return due now: last month, or the last full quarter", () => {
    expect(defaultPeriod("2026-11-28", 1)).toBe("2026-10");
    expect(defaultPeriod("2026-01-05", 1)).toBe("2025-12");
    expect(defaultPeriod("2026-11-28", 3)).toBe("2026-07");
    expect(defaultPeriod("2026-01-05", 3)).toBe("2025-10");
    expect(defaultPeriod("2026-04-02", 3)).toBe("2026-01");
    expect(fyStartOf("2026-03-31")).toBe(2025);
    expect(fyStartOf("2026-04-01")).toBe(2026);
  });

  it("shows the period as Swipe does, and GSTR-7's due date on the 10th of the next month", () => {
    expect(longDate("2026-06-01")).toBe("1 Jun, 2026");
    expect(longDate("2026-06-30")).toBe("30 Jun, 2026");
    expect(gstr7DueDate("2026-10")).toBe("10 Nov, 2026");
    expect(gstr7DueDate("2026-12")).toBe("10 Jan, 2027");
  });

  it("sums a register the same way the file is built", () => {
    const { register } = buildGstr1Register([doc(1), b2c(3)], { gstin: SELLER, fp: "102026" });
    const s = gstr1Summary(register);
    expect(s.liability.total).toBe(18000 + 18000);
    expect(s.rows.find((r) => r.key === "hsn")?.count).toBe(2);
  });
});

describe("GSTR-3B", () => {
  const exportDoc = doc(5, {
    customer: { name: "Overseas Ltd", gstin: null, stateCode: "96" },
    placeOfSupply: "96",
    supplyType: "export_igst",
  });
  const rcm = doc(6, { supplyType: "reverse_charge" });
  const b2cl = doc(7, {
    customer: { name: "Walk-in Mumbai", gstin: null, stateCode: "27" },
    total: "177000.00",
    taxableTotal: "150000.00",
    igstTotal: "27000.00",
    lines: [{ ...doc(7).lines[0], unitPrice: "150000.00", taxableValue: "150000.00", igst: "27000.00", total: "177000.00" }],
  });
  const b2csInter = doc(8, { customer: { name: "Walk-in Pune", gstin: null, stateCode: "27" } });
  const nilLine = doc(9, {
    customer: { name: "Customer 9", gstin: "29AABCU9603R1ZJ", stateCode: "29" },
    placeOfSupply: "29",
    isInterstate: false,
    total: "500.00",
    taxableTotal: "500.00",
    igstTotal: "0.00",
    lines: [{ ...doc(9).lines[0], hsn: "070200", taxRate: "0", unitPrice: "500.00", taxableValue: "500.00", igst: "0.00", total: "500.00" }],
  });

  const r = () =>
    buildGstr3b(
      buildGstr1Register([doc(1), b2c(3), creditNote, exportDoc, rcm, b2cl, b2csInter, nilLine], { gstin: SELLER, fp: "102026" }).register
    );

  it("puts taxable sales in 3.1(a), credit notes netted, and exports in 3.1(b)", () => {
    const g = r();
    // B2B 1000 + B2CS 1000 + RCM 1000 + B2CL 150000 + B2CS inter 1000 − credit note 100.
    expect(g.outward.taxable.taxable).toBe(15390000);
    expect(g.outward.taxable.cgst).toBe(9000);
    expect(g.outward.taxable.sgst).toBe(9000);
    // IGST: B2B 180 + B2CL 27000 + B2CS inter 180 − note 18; none for the reverse-charge sale.
    expect(g.outward.taxable.igst).toBe(2734200);
    expect(g.outward.zeroRated).toMatchObject({ taxable: 100000, igst: 18000, cgst: 0, sgst: 0 });
    expect(g.outward.nilExempt).toBe(50000);
    expect(g.outward.nonGst).toBe(0);
  });

  it("counts a reverse-charge sale's value but not its tax, which the buyer pays", () => {
    const g = r();
    expect(g.reverseChargeTaxable).toBe(100000);
    const without = buildGstr3b(buildGstr1Register([doc(1)], { gstin: SELLER, fp: "102026" }).register);
    const withRcm = buildGstr3b(buildGstr1Register([doc(1), rcm], { gstin: SELLER, fp: "102026" }).register);
    expect(withRcm.outward.taxable.taxable - without.outward.taxable.taxable).toBe(100000);
    expect(withRcm.payable.total).toBe(without.payable.total);
  });

  it("lists inter-State sales to unregistered buyers by place of supply in 3.2", () => {
    expect(r().interStateUnregistered).toEqual([{ pos: "27", taxable: 15100000, igst: 2718000 }]);
  });

  it("works out the tax payable before ITC from 3.1(a) and 3.1(b)", () => {
    const g = r();
    expect(g.payable).toEqual({ igst: 2734200 + 18000, cgst: 9000, sgst: 9000, cess: 0, total: 2734200 + 18000 + 18000 });
  });

  it("comes with the GSTR-1 summary, and downloads as its own workbook", async () => {
    const body = await (await get("period=2026-10&months=1")).json();
    expect(body.gstr3b.payable.total).toBe(body.summary.liability.total);

    const res = await GET3B(new NextRequest("http://localhost/api/billing/gst-returns/gstr3b?period=2026-10&months=1&format=excel"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${SELLER}_GSTR3B_OCT-2026.xlsx"`);
    const summary = await (await GET3B(new NextRequest("http://localhost/api/billing/gst-returns/gstr3b?period=2026-10"))).json();
    expect(summary.gstr3b.outward.taxable.taxable).toBe(290000);
    expect((await GET3B(new NextRequest("http://localhost/api/billing/gst-returns/gstr3b?period=2026-10&format=json"))).status).toBe(400);
  });

  it("prints as a PDF from the 3B print page, as the signed-in user", async () => {
    fake.renderPdf.mockReset().mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
    const res = await GET3B(new NextRequest("http://localhost/api/billing/gst-returns/gstr3b?period=2026-10&months=1&format=pdf"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${SELLER}_GSTR3B_OCT-2026.pdf"`);
    expect(fake.renderPdf.mock.calls[0][0]).toMatchObject({
      path: `/print/billing/gstr3b?period=2026-10&months=1&gstin=${SELLER}`,
      workspaceId: "ws-1",
    });

    fake.renderPdf.mockRejectedValue(new PdfUnavailableError("No Chrome or Edge was found"));
    const down = await GET3B(new NextRequest("http://localhost/api/billing/gst-returns/gstr3b?period=2026-10&format=pdf"));
    expect(down.status).toBe(503);
  });
});

describe("the month folder's names", () => {
  it("names the folder by the month's place in the financial year", () => {
    expect(periodFolderName("2026-04", 1)).toBe("1.April-26");
    expect(periodFolderName("2026-10", 1)).toBe("7.October-26");
    expect(periodFolderName("2027-03", 1)).toBe("12.March-27");
    expect(periodFolderName("2026-04", 3)).toBe("Q1.April-June-26");
    expect(periodFolderName("2027-01", 3)).toBe("Q4.January-March-27");
    expect(periodFolderName("2026-12", 1)).toBe("9.December-26");
  });

  it("adds the GSTIN to the ZIP's name only when there is more than one", () => {
    expect(periodZipName("2026-10", 1, SELLER, false)).toBe("7.October-26.zip");
    expect(periodZipName("2026-10", 1, SELLER, true)).toBe(`7.October-26 (${SELLER}).zip`);
  });

  it("stamps the JSON with India time", () => {
    expect(istStamp(new Date("2026-11-03T10:45:00Z"))).toBe("03112026161500");
    expect(istStamp(new Date("2026-12-31T19:00:00Z"))).toBe("01012027003000");
  });

  it("names bills by running number, and by full number when two series share one", () => {
    const d = (docType: ExportDocument["docType"], number: string, sequence: number | null) => ({ docType, number, sequence });
    expect(
      billFileNames([
        d("invoice", "INV/26-27/0034", 34),
        d("invoice", "EXP/26-27/0001", 1),
        d("invoice", "INV/26-27/0001", 1),
        d("credit_note", "CN/26-27/0001", 1),
        d("debit_note", "DN-7", null),
      ])
    ).toEqual(["Bill-34", "Bill-EXP-26-27-0001", "Bill-INV-26-27-0001", "Credit note-1", "Debit note-DN-7"]);
  });
});

describe("GSTR-1 tables on screen", () => {
  it("lists each document under its table, a cancelled one under the table it would have been in", async () => {
    fake.loadPeriodDocuments.mockResolvedValue([doc(1), doc(2, { status: "cancelled" }), b2c(3), creditNote]);
    const body = await (await get("period=2026-10&months=1")).json();
    const at = Object.fromEntries(body.documents.map((d: { number: string; section: string }) => [d.number, d.section]));
    expect(at).toEqual({
      "INV/26-27/0001": "b2b",
      "INV/26-27/0002": "b2b",
      "INV/26-27/0003": "b2cs",
      "CN/26-27/0001": "cdnr",
    });
    expect(body.documents[1]).toMatchObject({ status: "cancelled", pos: "27" });
    expect(body.b2cs).toEqual([
      expect.objectContaining({ splyTy: "INTRA", pos: "29", rate: 18, taxable: 100000, cgst: 9000, sgst: 9000 }),
    ]);
    expect(body.nil).toEqual([]);
  });
});

describe("review fixes", () => {
  it("converts a foreign-currency export to rupees at its exchange rate", () => {
    const usd = doc(5, {
      customer: { name: "Overseas Ltd", gstin: null, stateCode: "96" },
      placeOfSupply: "96",
      supplyType: "export_lut",
      igstTotal: "0.00",
      total: "1000.00",
      currency: "USD",
      exchangeRate: "83",
      lines: [{ ...doc(5).lines[0], igst: "0.00", total: "1000.00" }],
    });
    const g = buildGstr3b(buildGstr1Register([usd], { gstin: SELLER, fp: "102026" }).register);
    // USD 1,000 at 83 is ₹83,000.
    expect(g.outward.zeroRated.taxable).toBe(83_000_00);
  });

  it("counts delivery challans under Documents issued, and in no supply table", () => {
    const challan = doc(4, { docType: "delivery_challan", number: "DC/26-27/0004", challanType: "job_work" });
    const { register } = buildGstr1Register([doc(1), challan], { gstin: SELLER, fp: "102026" });
    expect(register.entries).toHaveLength(1);
    const natures = register.docIssue.map((r) => r.nature);
    expect(natures).toContain(1);
    expect(natures.length).toBe(2);
  });

  it("leaves a reverse-charge sale's tax out of the GSTR-1 liability, as 3B 6.1 does", () => {
    const rcm = doc(6, { supplyType: "reverse_charge" });
    const without = gstr1Summary(buildGstr1Register([doc(1)], { gstin: SELLER, fp: "102026" }).register);
    const withRcm = gstr1Summary(buildGstr1Register([doc(1), rcm], { gstin: SELLER, fp: "102026" }).register);
    expect(withRcm.liability.total).toBe(without.liability.total);
  });
});
