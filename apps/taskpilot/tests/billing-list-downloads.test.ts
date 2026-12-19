import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

/**
 * The Sales list's downloads, as Swipe has them: a report of the list (Excel
 * or PDF) and the picked documents' PDFs in one ZIP. The session, database,
 * company and PDF printer are faked; each awaited query takes the next result
 * from `queue`.
 */
const fake = vi.hoisted(() => {
  const queue: unknown[][] = [];
  const chain = (): unknown => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") {
            const result = queue.shift() ?? [];
            return (resolve: (v: unknown) => void) => resolve(result);
          }
          return () => proxy;
        },
      }
    );
    return proxy;
  };
  return {
    queue,
    db: { select: () => chain() },
    renderPdf: vi.fn(),
    loadCompany: vi.fn(),
  };
});

vi.mock("@/data/store", () => ({ db: fake.db }));
vi.mock("@/lib/auth", () => ({ getServerUser: vi.fn(), getUserContext: vi.fn() }));
vi.mock("@/lib/billing/company", async (orig) => ({
  ...(await orig<typeof import("@/lib/billing/company")>()),
  loadCompany: fake.loadCompany,
}));
vi.mock("@/lib/billing/pdf", () => {
  class PdfUnavailableError extends Error {}
  return { PdfUnavailableError, renderPdf: fake.renderPdf };
});

import { and } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { NextRequest } from "next/server";
import { POST as bulkPdf } from "@/app/api/billing/documents/bulk-pdf/route";
import { GET as report } from "@/app/api/billing/documents/report/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { listFilter } from "@/lib/billing/list-filter";
import { PdfUnavailableError } from "@/lib/billing/pdf";
import {
  buildRegisterExcel,
  registerFileBase,
  registerTotals,
  statusWord,
  type RegisterMeta,
  type RegisterRow,
} from "@/lib/billing/report/register-model";
import { reportRanges } from "@/lib/billing/report/ranges";
import { chargeLines } from "@/lib/billing/report/register-server";
import { fileNameOf } from "@/lib/save-file";
import { readZip } from "./helpers/read-zip";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

beforeEach(() => {
  fake.queue.length = 0;
  vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as Awaited<ReturnType<typeof getServerUser>>);
  vi.mocked(getUserContext).mockResolvedValue({
    activeWorkspace: { id: "ws-1", type: "organization", orgId: "org-1", role: "owner" },
  } as unknown as Awaited<ReturnType<typeof getUserContext>>);
  fake.loadCompany.mockReset().mockResolvedValue({
    profile: { companyName: "Shashi Traders" },
    orgName: "shashi",
    registrations: [{ id: null, gstin: "29AABCU9603R1ZJ" }],
  });
  fake.renderPdf.mockReset().mockImplementation(async ({ path }: { path: string }) => new TextEncoder().encode(`%PDF ${path}`));
});

// --- The list's filters -------------------------------------------------------------

const sqlOf = (params: string, today = "2026-11-29") => {
  const { conditions, shared } = listFilter("ws-1", new URLSearchParams(params), today);
  const dialect = new PgDialect();
  return { list: dialect.sqlToQuery(and(...conditions)!), tabs: dialect.sqlToQuery(and(...shared)!) };
};

describe("one set of filters for the list, its report and its downloads", () => {
  it("leaves drafts out unless the Drafts tab is open", () => {
    expect(sqlOf("").list.sql).toMatch(/"status" <> \$\d/);
    expect(sqlOf("").list.params).toContain("draft");
    expect(sqlOf("status=draft").list.params).toContain("draft");
    expect(sqlOf("status=draft").list.sql).toMatch(/"status" = \$\d/);
  });

  it("reads the invoice payment tabs from what is paid against what can be paid", () => {
    const overdue = sqlOf("status=overdue");
    expect(overdue.list.sql).toMatch(/"amount_paid" < \("billing_documents"\."total" \+ "billing_documents"\."net_adjustment"\)/);
    expect(overdue.list.sql).toMatch(/"due_date" < \$\d/);
    expect(overdue.list.params).toContain("2026-11-29");
    // The tab counts are over everything but the tab itself.
    expect(overdue.tabs.sql).not.toMatch(/due_date/);
  });

  it("narrows by dates, year, search and type", () => {
    const q = sqlOf("type=credit_note&from=2026-11-01&to=2026-11-30&fy=2026-27&q=ravi%_");
    expect(q.list.params).toEqual(expect.arrayContaining(["ws-1", "credit_note", "2026-11-01", "2026-11-30", "2026-27", "%ravi\\%\\_%"]));
    // A date that is not one is ignored, not passed to the database.
    expect(sqlOf("from=yesterday").list.params).not.toContain("yesterday");
  });
});

// --- The register -------------------------------------------------------------------

const line = (over: Partial<RegisterRow["lines"][number]> = {}): RegisterRow["lines"][number] => ({
  name: "Office chair",
  hsn: "940130",
  quantity: 4,
  unit: "PCS",
  rate: 350000,
  discount: 0,
  taxable: 1400000,
  taxRate: 18,
  cgst: 126000,
  sgst: 126000,
  igst: 0,
  cess: 0,
  total: 1652000,
  ...over,
});

const row = (n: number, over: Partial<RegisterRow> = {}): RegisterRow => ({
  id: ID(n),
  docType: "invoice",
  number: `INV/26-27/000${n}`,
  status: "active",
  issueDate: `2026-11-1${n}`,
  dueDate: "2026-11-25",
  customer: { name: `Customer ${n}`, gstin: "29AAGCR4375J1ZU", phone: "9000000001" },
  placeOfSupply: "29",
  against: null,
  reference: null,
  taxable: 1400000,
  cgst: 126000,
  sgst: 126000,
  igst: 0,
  cess: 0,
  roundOff: 0,
  total: 1652000,
  payable: 1652000,
  paid: 0,
  modes: [],
  expenses: 0,
  lines: [line()],
  ...over,
});

const meta: RegisterMeta = {
  type: "invoice",
  company: "Shashi Traders",
  gstin: "29AABCU9603R1ZJ",
  from: "2026-11-01",
  to: "2026-11-30",
  filters: [],
  generatedAt: "29-11-2026 01:14",
};

describe("the register", () => {
  const rows = [
    row(1, { paid: 1652000, modes: ["upi", "cash"], expenses: 47050 }),
    row(2, { paid: 500000 }),
    row(3, { status: "cancelled" }),
  ];

  it("counts cancelled bills in the list but not the totals", () => {
    expect(registerTotals(rows)).toMatchObject({
      bills: 2,
      taxable: 2800000,
      total: 3304000,
      paid: 2152000,
      balance: 1152000,
      expenses: 47050,
    });
  });

  it("words each bill's status as the list does", () => {
    expect(statusWord(rows[0], "2026-11-29")).toBe("Paid");
    expect(statusWord(rows[1], "2026-11-29")).toBe("Overdue");
    expect(statusWord(rows[1], "2026-11-20")).toBe("Partly paid");
    expect(statusWord(rows[2], "2026-11-29")).toBe("Cancelled");
    expect(statusWord(row(4, { docType: "credit_note" }), "2026-11-29")).toBe("Issued");
  });

  it("names the file after the list and the period", () => {
    expect(registerFileBase(meta)).toBe("Sales register 01-11-2026 to 30-11-2026");
    expect(registerFileBase({ type: "credit_note", from: null, to: null })).toBe("Credit notes register All dates");
  });

  it("makes a bill-wise and an item-wise sheet, with real dates and totals", () => {
    const wb = XLSX.read(buildRegisterExcel(rows, meta, "2026-11-29"), { type: "array", cellDates: true });
    expect(wb.SheetNames).toEqual(["Bill-wise", "Item-wise"]);

    const bills = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Bill-wise"], { header: 1, raw: true });
    expect(bills[0]).toEqual(["Sales register"]);
    const header = bills[5] as string[];
    expect(header.slice(0, 4)).toEqual(["Date", "Number", "Status", "Customer"]);
    const col = (name: string) => header.indexOf(name);
    const first = bills[6] as unknown[];
    expect(first[col("Date")]).toBeInstanceOf(Date);
    expect(first[col("Number")]).toBe("INV/26-27/0001");
    expect(first[col("Total")]).toBe(16520);
    expect(first[col("Payment mode")]).toBe("UPI, Cash");
    expect(first[col("Expenses (non-GST, in total)")]).toBe(470.5);
    expect((bills[8] as unknown[])[col("Status")]).toBe("Cancelled");
    const foot = bills[9] as unknown[];
    expect(foot[0]).toBe("Total (2 bills)");
    expect(foot[col("Total")]).toBe(33040);
    expect(foot[col("Balance")]).toBe(11520);

    const items = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Item-wise"], { header: 1, raw: true });
    const itemHeader = items[5] as string[];
    expect(itemHeader).toContain("HSN/SAC");
    // The cancelled bill's lines are left out; the foot adds the bills' non-GST expenses.
    expect(items.slice(6, -3)).toHaveLength(2);
    expect((items.at(-2) as unknown[])[0]).toBe("Expenses (non-GST)");
    expect((items.at(-2) as unknown[])[itemHeader.indexOf("Amount")]).toBe(470.5);
    expect((items[6] as unknown[])[itemHeader.indexOf("Qty")]).toBe(4);
    expect((items.at(-1) as unknown[])[itemHeader.indexOf("Amount")]).toBe(33040);
  });

  it("writes dates as whole days, whatever the server's time zone", () => {
    const wb = XLSX.read(buildRegisterExcel(rows, meta, "2026-11-29"), { type: "array" });
    const cell = wb.Sheets["Bill-wise"]["A7"];
    // 11-11-2026 is day 46337 in Excel.
    expect(cell).toMatchObject({ t: "n", v: 46337, w: "11-11-2026" });
  });

  it("lists charges as item rows, so the item-wise sheet adds up to the bills", () => {
    const shipping = line({
      name: "Shipping",
      hsn: "",
      quantity: 1,
      unit: "",
      rate: 50000,
      taxable: 50000,
      cgst: 4500,
      sgst: 4500,
      total: 59000,
      charge: true,
    });
    const bill = row(1, {
      taxable: 1450000,
      cgst: 130500,
      sgst: 130500,
      roundOff: 50,
      total: 1711050,
      payable: 1711050,
      lines: [line(), shipping],
    });
    const wb = XLSX.read(buildRegisterExcel([bill], meta, "2026-11-29"), { type: "array" });
    const items = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Item-wise"], { header: 1, raw: true });
    const header = items[5] as string[];
    const amount = header.indexOf("Amount");
    expect((items[7] as unknown[])[header.indexOf("Item")]).toBe("Shipping (charge)");
    expect(items.slice(-3).map((r) => [(r as unknown[])[0], (r as unknown[])[amount]])).toEqual([
      ["Total", 17110],
      ["Round off on bills", 0.5],
      ["Total of bills", 17110.5],
    ]);
    const bills = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Bill-wise"], { header: 1, raw: true });
    const billHeader = bills[5] as string[];
    expect((bills.at(-1) as unknown[])[billHeader.indexOf("Round off")]).toBe(0.5);
    expect((bills.at(-1) as unknown[])[billHeader.indexOf("Total")]).toBe(17110.5);
  });

  it("reads a bill's stored charges, after their share of the extra discount", () => {
    expect(
      chargeLines([
        { name: "Packing", amount: "200.00", taxableValue: "180.00", taxRate: "18", cgst: "16.20", sgst: "16.20", igst: "0", total: "212.40" },
        { name: "Freight", amount: "100", taxRate: "5", cgst: "0", sgst: "0", igst: "5.00", total: "105.00" },
      ])
    ).toEqual([
      expect.objectContaining({ name: "Packing", rate: 20000, discount: 2000, taxable: 18000, taxRate: 18, cgst: 1620, total: 21240, charge: true }),
      expect.objectContaining({ name: "Freight", rate: 10000, discount: 0, taxable: 10000, igst: 500, total: 10500 }),
    ]);
    expect(chargeLines(null)).toEqual([]);
  });

  it("adds the invoice a note is against, and drops payment columns, for notes", () => {
    const note = row(5, { docType: "credit_note", number: "CN/26-27/0001", against: "INV/26-27/0001" });
    const wb = XLSX.read(buildRegisterExcel([note], { ...meta, type: "credit_note" }, "2026-11-29"), { type: "array" });
    const header = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Bill-wise"], { header: 1 })[5] as string[];
    expect(header).toContain("Against invoice");
    expect(header).not.toContain("Paid");
  });
});

describe("the report's date ranges", () => {
  it("offers this week from Monday, this and last month, the quarter and the year", () => {
    const r = Object.fromEntries(reportRanges("2026-11-29").map((x) => [x.key, [x.from, x.to, x.label]]));
    expect(r.week).toEqual(["2026-11-23", "2026-11-29", "This week"]);
    expect(r.month).toEqual(["2026-11-01", "2026-11-29", "This month"]);
    expect(r["last-month"]).toEqual(["2026-10-01", "2026-10-31", "Last month"]);
    expect(r.quarter).toEqual(["2026-10-01", "2026-11-29", "This quarter"]);
    expect(r.fy).toEqual(["2026-04-01", "2027-03-31", "FY 2026-27"]);
  });

  it("crosses the year in January, and follows the list's year", () => {
    const r = Object.fromEntries(reportRanges("2027-01-05", "2025-26").map((x) => [x.key, [x.from, x.to]]));
    expect(r["last-month"]).toEqual(["2026-12-01", "2026-12-31"]);
    expect(r.quarter).toEqual(["2027-01-01", "2027-01-05"]);
    expect(r.fy).toEqual(["2025-04-01", "2026-03-31"]);
  });
});

// --- The routes ---------------------------------------------------------------------

/** One document as the register's query returns it. */
const dbDoc = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n),
  docType: "invoice",
  number: `INV/26-27/000${n}`,
  status: "active",
  issueDate: `2026-11-1${n}`,
  dueDate: "2026-11-25",
  customer: { name: `Customer ${n}`, gstin: null, phone: "9000000001" },
  placeOfSupply: "29",
  reference: null,
  taxableTotal: "1000.00",
  cgstTotal: "90.00",
  sgstTotal: "90.00",
  igstTotal: "0.00",
  cessTotal: "0.00",
  roundOff: "0.00",
  total: "1180.00",
  netAdjustment: "0.00",
  amountPaid: "1180.00",
  expenses: [{ name: "Cab fare", amount: "350" }],
  adjustsDocumentId: null,
  ...over,
});

const dbLine = (documentId: string) => ({
  documentId,
  name: "Widget",
  hsn: "847130",
  quantity: "1.000",
  unit: "PCS",
  unitPrice: "1000.00",
  discountAmount: "0.00",
  taxableValue: "1000.00",
  taxRate: "18",
  cgst: "90.00",
  sgst: "90.00",
  igst: "0.00",
  cess: "0.00",
  total: "1180.00",
});

const getReport = (q: string) => report(new NextRequest(`http://localhost/api/billing/documents/report?${q}`));

describe("GET /api/billing/documents/report", () => {
  it("downloads the list as an Excel register named for the period", async () => {
    const charges = [{ name: "Cab fare", amount: "100.00", taxRate: "0", cgst: "0", sgst: "0", igst: "0", total: "100.00" }];
    fake.queue.push(
      [dbDoc(1, { charges }), dbDoc(2)],
      [dbLine(ID(1)), dbLine(ID(2))],
      [{ documentId: ID(1), mode: "upi" }]
    );
    const res = await getReport("type=invoice&from=2026-11-01&to=2026-11-30&format=excel");
    expect(res.status).toBe(200);
    expect(fileNameOf(res.headers.get("content-disposition"))).toBe("Sales register 01-11-2026 to 30-11-2026.xlsx");
    const wb = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: "array" });
    const bills = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Bill-wise"], { header: 1 });
    expect(bills[1]).toEqual(["Shashi Traders · GSTIN 29AABCU9603R1ZJ"]);
    expect(bills.slice(6, -1)).toHaveLength(2);
    const items = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Item-wise"], { header: 1 });
    // Item rows, then Total, Expenses (non-GST) and Total of bills.
    expect(items.slice(6, -3).map((r) => (r as unknown[])[4])).toEqual(["Widget", "Cab fare (charge)", "Widget"]);
  });

  it("prints the PDF from the register page as the caller, with the same filters", async () => {
    fake.queue.push([dbDoc(1)], [dbLine(ID(1))], []);
    const res = await getReport("type=invoice&status=paid&from=2026-11-01&to=2026-11-30&format=pdf");
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(fileNameOf(res.headers.get("content-disposition"))).toBe("Sales register 01-11-2026 to 30-11-2026.pdf");
    const { path, workspaceId } = fake.renderPdf.mock.calls[0][0];
    expect(path).toBe("/print/billing/register?type=invoice&status=paid&from=2026-11-01&to=2026-11-30");
    expect(workspaceId).toBe("ws-1");
  });

  it("refuses other formats", async () => {
    expect((await getReport("format=csv")).status).toBe(400);
  });
});

const postBulk = (body: unknown) =>
  bulkPdf(
    new NextRequest("http://localhost/api/billing/documents/bulk-pdf", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    })
  );

describe("POST /api/billing/documents/bulk-pdf", () => {
  it("zips the picked documents' PDFs, in the copies asked for, named by number", async () => {
    fake.queue.push([
      { id: ID(1), number: "INV/26-27/0001", docType: "invoice" },
      { id: ID(2), number: "INV/26-27/0002", docType: "invoice" },
    ]);
    const res = await postBulk({ ids: [ID(1), ID(2)], copies: ["original", "transport", "bogus"] });
    expect(res.status).toBe(200);
    expect(fileNameOf(res.headers.get("content-disposition"))).toMatch(/^Invoices \d{2}-\d{2}-\d{4}\.zip$/);
    const files = readZip(new Uint8Array(await res.arrayBuffer()));
    expect([...files.keys()]).toEqual(["INV-26-27-0001.pdf", "INV-26-27-0002.pdf"]);
    expect(files.get("INV-26-27-0001.pdf")!.toString()).toBe(`%PDF /print/billing/${ID(1)}?copies=original,transport`);
  });

  it("says which drafts were left out and which bills failed, and keeps the rest", async () => {
    fake.queue.push([
      { id: ID(1), number: "INV/26-27/0001", docType: "invoice" },
      { id: ID(2), number: "INV/26-27/0002", docType: "invoice" },
    ]);
    fake.renderPdf.mockImplementation(async ({ path }: { path: string }) => {
      if (path.includes(ID(1))) throw new Error("timeout");
      return new Uint8Array([37, 80, 68, 70]);
    });
    const files = readZip(new Uint8Array(await (await postBulk({ ids: [ID(1), ID(2), ID(3)] })).arrayBuffer()));
    expect([...files.keys()]).toEqual(["INV-26-27-0002.pdf", "Read me.txt"]);
    expect(files.get("Read me.txt")!.toString()).toMatch(/INV\/26-27\/0001: the PDF could not be made/);
    expect(files.get("Read me.txt")!.toString()).toMatch(/1 document was left out/);
  });

  it("asks for between 1 and 50, and says when nothing can be printed", async () => {
    expect((await postBulk({ ids: [] })).status).toBe(400);
    expect((await postBulk({ ids: Array.from({ length: 51 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`) })).status).toBe(400);
    fake.queue.push([]);
    expect((await postBulk({ ids: [ID(1)] })).status).toBe(400);
    fake.queue.push([{ id: ID(1), number: "INV/26-27/0001", docType: "invoice" }]);
    fake.renderPdf.mockRejectedValue(new PdfUnavailableError("No Chrome or Edge was found"));
    const res = await postBulk({ ids: [ID(1)] });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/No Chrome or Edge/);
  });
});

describe("file names from the server", () => {
  it("reads quoted, bare and UTF-8 names", () => {
    expect(fileNameOf('attachment; filename="7.October-26.zip"')).toBe("7.October-26.zip");
    expect(fileNameOf("attachment; filename=report.xlsx")).toBe("report.xlsx");
    expect(fileNameOf("attachment; filename*=UTF-8''Sales%20register.pdf")).toBe("Sales register.pdf");
    expect(fileNameOf(null)).toBeNull();
  });
});

describe("register amounts in rupees", () => {
  it("converts a foreign-currency bill's charges at its exchange rate", async () => {
    const { chargeLines } = await import("@/lib/billing/report/register-server");
    const [line] = chargeLines([{ name: "Freight", amount: "10.00", taxRate: "0", cgst: "0", sgst: "0", igst: "0", total: "10.00" }], "83");
    // USD 10 at 83 is ₹830.
    expect(line.total).toBe(830_00);
    expect(line.taxable).toBe(830_00);
  });
});
