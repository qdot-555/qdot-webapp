import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

/**
 * GSTR-7: GST TDS deducted on payments to suppliers. The database, session and
 * company are faked; each awaited query takes the next result from `queue`, and
 * every chained call is kept in `calls` so a test can see what was written.
 */
const fake = vi.hoisted(() => {
  const queue: unknown[][] = [];
  const calls: Array<[string, unknown[]]> = [];
  const chain = (): unknown => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") {
            const result = queue.shift() ?? [];
            return (resolve: (v: unknown) => void) => resolve(result);
          }
          return (...args: unknown[]) => {
            calls.push([String(prop), args]);
            return proxy;
          };
        },
      }
    );
    return proxy;
  };
  return {
    queue,
    calls,
    db: { select: () => chain(), insert: () => chain(), update: () => chain(), delete: () => chain() },
    ctx: { userId: "user-1", orgId: "org-1", workspaceId: "ws-1", canEdit: true, canManage: true },
    loadCompany: vi.fn(),
  };
});

vi.mock("@/data/store", () => ({ db: fake.db }));
vi.mock("@/lib/billing/company", () => ({ loadCompany: fake.loadCompany }));
vi.mock("@/lib/billing/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/billing/server")>()),
  requireBillingContext: async () => ({ ctx: fake.ctx }),
}));

import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/billing/tds/route";
import { DELETE, PATCH } from "@/app/api/billing/tds/[id]/route";
import { buildGstr7Excel } from "@/lib/billing/tds-excel";
import {
  gstr7Table3,
  gstr7Totals,
  isInterState,
  tdsDeductionSchema,
  tdsOn,
  type TdsDeduction,
} from "@/lib/billing/tds";

const DEDUCTOR = "29AABCU9603R1ZJ"; // Karnataka
const LOCAL = "29AAGCR4375J1ZU"; // Karnataka supplier
const OTHER = "27AAPFU0939F1ZV"; // Maharashtra supplier
const ID = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  fake.queue.length = 0;
  fake.calls.length = 0;
  Object.assign(fake.ctx, { canEdit: true, canManage: true });
  fake.loadCompany.mockReset().mockResolvedValue({
    profile: { companyName: "Shashi Traders" },
    orgName: "shashi",
    registrations: [{ id: null, gstin: DEDUCTOR }],
  });
});

const deduction = (over: Partial<TdsDeduction> = {}): TdsDeduction => ({
  id: ID,
  gstin: DEDUCTOR,
  deducteeGstin: LOCAL,
  deducteeName: "Test Buyer Karnataka Pvt Ltd",
  paidOn: "2026-10-15",
  amountPaid: 3_00_000_00,
  interState: false,
  igst: 0,
  cgst: 3_000_00,
  sgst: 3_000_00,
  reference: "PO-17",
  notes: null,
  ...over,
});

/** A row as the database returns it. */
const dbRow = (over: Record<string, unknown> = {}) => ({
  id: ID,
  orgId: "org-1",
  workspaceId: "ws-1",
  gstin: DEDUCTOR,
  deducteeGstin: OTHER,
  deducteeName: "Test Buyer Maharashtra LLP",
  paidOn: "2026-10-15",
  amountPaid: "300000.00",
  interState: true,
  igst: "6000.00",
  cgst: "0.00",
  sgst: "0.00",
  reference: null,
  notes: null,
  createdByUserId: "user-1",
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe("the TDS under section 51", () => {
  it("is 2% IGST across States and 1% CGST + 1% SGST within one", () => {
    expect(tdsOn(3_00_000_00, true)).toEqual({ igst: 6_000_00, cgst: 0, sgst: 0 });
    expect(tdsOn(3_00_000_00, false)).toEqual({ igst: 0, cgst: 3_000_00, sgst: 3_000_00 });
    // Rounded to the paisa.
    expect(tdsOn(2_50_001_55, false)).toEqual({ igst: 0, cgst: 2_500_02, sgst: 2_500_02 });
  });

  it("reads inter-State from the two GSTINs' State codes", () => {
    expect(isInterState(DEDUCTOR, OTHER)).toBe(true);
    expect(isInterState(DEDUCTOR, LOCAL)).toBe(false);
  });

  it("checks the supplier's GSTIN, the amount and the date", () => {
    const base = { gstin: DEDUCTOR, deducteeGstin: OTHER, deducteeName: "X", paidOn: "2026-10-15", amountPaid: "3,00,000" };
    expect(tdsDeductionSchema.parse(base).amountPaid).toBe(300000);
    expect(tdsDeductionSchema.parse({ ...base, deducteeGstin: "27aapfu0939f1zv" }).deducteeGstin).toBe(OTHER);
    const fail = (over: object) => tdsDeductionSchema.safeParse({ ...base, ...over }).error?.issues[0]?.message;
    expect(fail({ deducteeGstin: "27AAPFU0939F1ZM" })).toMatch(/GSTIN/);
    expect(fail({ deducteeGstin: DEDUCTOR })).toMatch(/your own/);
    expect(fail({ amountPaid: "0" })).toMatch(/more than zero/);
    expect(fail({ amountPaid: "10.555" })).toMatch(/two decimals/);
    expect(fail({ paidOn: "15-10-2026" })).toMatch(/date/);
    expect(fail({ deducteeName: " " })).toMatch(/name/);
  });

  it("adds payments to the same supplier into one table 3 row, and totals table 5", () => {
    const rows = [
      deduction(),
      deduction({ id: "b", amountPaid: 1_00_000_00, cgst: 1_000_00, sgst: 1_000_00 }),
      deduction({ id: "c", deducteeGstin: OTHER, deducteeName: "M", interState: true, igst: 6_000_00, cgst: 0, sgst: 0 }),
    ];
    expect(gstr7Table3(rows)).toEqual([
      expect.objectContaining({ deducteeGstin: OTHER, amountPaid: 3_00_000_00, igst: 6_000_00 }),
      expect.objectContaining({ deducteeGstin: LOCAL, amountPaid: 4_00_000_00, cgst: 4_000_00, sgst: 4_000_00 }),
    ]);
    expect(gstr7Totals(rows)).toEqual({
      deductions: 3,
      amountPaid: 7_00_000_00,
      igst: 6_000_00,
      cgst: 4_000_00,
      sgst: 4_000_00,
      total: 14_000_00,
    });
  });

  it("downloads as table 3, table 5 and the payments", () => {
    const wb = XLSX.read(
      buildGstr7Excel([deduction()], { gstin: DEDUCTOR, company: "Shashi Traders", periodLabel: "Oct 2026", dueBy: "10 Nov, 2026" }),
      { type: "array" }
    );
    expect(wb.SheetNames).toEqual(["Table 3 TDS", "Table 5 Tax", "Payments"]);
    const t3 = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Table 3 TDS"], { header: 1 });
    expect(t3[2]).toEqual(["Return period: Oct 2026 · Due by 10 Nov, 2026"]);
    expect(t3[5]).toEqual([LOCAL, "Test Buyer Karnataka Pvt Ltd", 300000, 0, 3000, 3000]);
    const t5 = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Table 5 Tax"], { header: 1 });
    expect(t5[5]).toEqual(["Tax deducted", "", 0, 3000, 3000, 6000]);
  });
});

const json = (url: string, method: string, body: unknown) =>
  new NextRequest(url, { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

const body = { gstin: DEDUCTOR, deducteeGstin: OTHER, deducteeName: "Test Buyer Maharashtra LLP", paidOn: "2026-10-15", amountPaid: "300000" };

describe("GET /api/billing/tds", () => {
  it("lists the month's deductions under the GSTIN, with the totals and due date", async () => {
    fake.queue.push([dbRow()]);
    const res = await GET(new NextRequest("http://localhost/api/billing/tds?period=2026-10"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ gstin: DEDUCTOR, dueBy: "10 Nov, 2026", period: { from: "2026-10-01", to: "2026-10-31" } });
    expect(data.rows[0]).toMatchObject({ amountPaid: 30000000, igst: 600000, interState: true });
    expect(data.totals.total).toBe(600000);
  });

  it("downloads the Excel named by GSTIN and month", async () => {
    fake.queue.push([dbRow()]);
    const res = await GET(new NextRequest("http://localhost/api/billing/tds?period=2026-10&format=excel"));
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${DEDUCTOR}_GSTR7_OCT-2026.xlsx"`);
  });

  it("asks for a month, and for a GSTIN to file under", async () => {
    expect((await GET(new NextRequest("http://localhost/api/billing/tds?period=2026"))).status).toBe(400);
    fake.loadCompany.mockResolvedValue({ profile: null, orgName: "x", registrations: [] });
    const res = await GET(new NextRequest("http://localhost/api/billing/tds?period=2026-10"));
    expect((await res.json()).error).toMatch(/no GSTIN/);
  });
});

describe("recording a deduction", () => {
  it("works the tax out itself, whatever the request says", async () => {
    fake.queue.push([dbRow()]);
    const res = await POST(json("http://localhost/api/billing/tds", "POST", { ...body, igst: "1" }));
    expect(res.status).toBe(201);
    const values = fake.calls.find(([name]) => name === "values")?.[1][0] as Record<string, unknown>;
    expect(values).toMatchObject({
      orgId: "org-1",
      workspaceId: "ws-1",
      createdByUserId: "user-1",
      gstin: DEDUCTOR,
      deducteeGstin: OTHER,
      amountPaid: "300000.00",
      interState: true,
      igst: "6000.00",
      cgst: "0.00",
      sgst: "0.00",
      reference: null,
    });
  });

  it("follows a chosen supply over the GSTINs", async () => {
    fake.queue.push([dbRow()]);
    await POST(json("http://localhost/api/billing/tds", "POST", { ...body, interState: false }));
    const values = fake.calls.find(([name]) => name === "values")?.[1][0] as Record<string, unknown>;
    expect(values).toMatchObject({ interState: false, igst: "0.00", cgst: "3000.00", sgst: "3000.00" });
  });

  it("refuses another company's GSTIN, a future date and viewers", async () => {
    const res = await POST(json("http://localhost/api/billing/tds", "POST", { ...body, gstin: LOCAL, deducteeGstin: OTHER }));
    expect((await res.json()).error).toMatch(/company's GSTINs/);
    expect((await POST(json("http://localhost/api/billing/tds", "POST", { ...body, paidOn: "2999-01-01" }))).status).toBe(400);
    fake.ctx.canEdit = false;
    expect((await POST(json("http://localhost/api/billing/tds", "POST", body))).status).toBe(403);
  });
});

describe("changing a deduction", () => {
  const params = { params: Promise.resolve({ id: ID }) };

  it("saves a correction with the tax worked out again, in the workspace only", async () => {
    fake.queue.push([dbRow({ amountPaid: "500000.00", igst: "10000.00" })]);
    const res = await PATCH(json(`http://localhost/api/billing/tds/${ID}`, "PATCH", { ...body, amountPaid: 500000 }), params);
    expect(res.status).toBe(200);
    const set = fake.calls.find(([name]) => name === "set")?.[1][0] as Record<string, unknown>;
    expect(set).toMatchObject({ amountPaid: "500000.00", igst: "10000.00" });
    fake.queue.push([]);
    expect((await PATCH(json(`http://localhost/api/billing/tds/${ID}`, "PATCH", body), params)).status).toBe(404);
  });

  it("lets only owners and admins delete", async () => {
    fake.queue.push([{ id: ID }]);
    expect((await DELETE(new NextRequest(`http://localhost/api/billing/tds/${ID}`), params)).status).toBe(200);
    fake.queue.push([]);
    expect((await DELETE(new NextRequest(`http://localhost/api/billing/tds/${ID}`), params)).status).toBe(404);
    fake.ctx.canManage = false;
    expect((await DELETE(new NextRequest(`http://localhost/api/billing/tds/${ID}`), params)).status).toBe(403);
    expect((await DELETE(new NextRequest("http://localhost/api/billing/tds/nope"), { params: Promise.resolve({ id: "nope" }) })).status).toBe(
      403
    );
  });
});

describe("a TDS deductor's own registration", () => {
  it("is accepted with D as its 14th character, while a supplier's must have Z", async () => {
    const { gstinCheckChar } = await import("@/lib/gstin");
    const first14 = "29BLRA12345B1D";
    const tdsGstin = first14 + gstinCheckChar(first14);
    const base = { gstin: tdsGstin, deducteeGstin: OTHER, deducteeName: "X", paidOn: "2026-10-15", amountPaid: "3,00,000" };
    expect(tdsDeductionSchema.safeParse(base).success).toBe(true);
    expect(tdsDeductionSchema.safeParse({ ...base, gstin: OTHER, deducteeGstin: tdsGstin }).success).toBe(false);
  });
});
