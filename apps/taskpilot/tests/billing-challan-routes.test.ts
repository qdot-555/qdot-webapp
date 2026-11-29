import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Delivering, returning and undoing on a delivery challan, and converting it.
 * Each awaited query takes the next result from `queue`; `sets` records what
 * each update wrote.
 */
const fake = vi.hoisted(() => {
  const queue: unknown[][] = [];
  const sets: Array<Record<string, unknown>> = [];
  const chain = (): unknown => {
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") {
            const result = queue.shift() ?? [];
            return (resolve: (v: unknown) => void) => resolve(result);
          }
          if (prop === "set") {
            return (values: Record<string, unknown>) => {
              sets.push(values);
              return proxy;
            };
          }
          return () => proxy;
        },
      }
    );
    return proxy;
  };
  const db = {
    select: () => chain(),
    update: () => chain(),
    transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { queue, sets, db, findDocumentRow: vi.fn(), loadDocument: vi.fn(), createDocument: vi.fn() };
});

vi.mock("@/data/store", () => ({ db: fake.db }));
vi.mock("@/lib/billing/read", () => ({ findDocumentRow: fake.findDocumentRow }));
vi.mock("@/lib/billing/server", async () => {
  const numbering = await import("@/lib/billing/numbering");
  const { inputFromDocument } = await import("@/lib/billing/document-input");
  const { NextResponse } = await import("next/server");
  return {
    BillingInputError: numbering.BillingInputError,
    billingError: (error: string, status: number) => NextResponse.json({ ok: false, error }, { status }),
    billingFailure: (e: unknown) => NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 }),
    finalizeDraft: vi.fn(),
    isUuid: () => true,
    findDocumentRow: fake.findDocumentRow,
    loadDocument: fake.loadDocument,
    createDocument: fake.createDocument,
    inputFromDocument,
    loadBillingSettings: async () => (await import("@/lib/billing/settings")).DEFAULT_BILLING_SETTINGS,
    requireBillingContext: async () => ({
      ctx: { userId: "u1", orgId: "org-1", workspaceId: "ws-1", canEdit: true, canManage: true },
    }),
  };
});

import { POST as action } from "@/app/api/billing/documents/[id]/actions/route";
import { POST as convert } from "@/app/api/billing/documents/[id]/convert/route";
import { sampleDocument } from "@/lib/billing/sample";
import { todayIst, type BillingDocument } from "@/lib/billing/types";

const challan = {
  id: "dc-1",
  docType: "delivery_challan",
  status: "open",
  issueDate: "2026-01-10",
  returnable: true,
  delivery: null,
  amountPaid: "0",
  sourceDocumentId: null,
  adjustsDocumentId: null,
  updatedAt: new Date("2026-01-10T09:00:00.123Z"),
};

const params = { params: Promise.resolve({ id: "dc-1" }) };
const post = (body: unknown) =>
  action(new NextRequest("http://localhost/api/billing/documents/dc-1/actions", { method: "POST", body: JSON.stringify(body) }), params);

beforeEach(() => {
  fake.queue.length = 0;
  fake.sets.length = 0;
  fake.findDocumentRow.mockReset();
  fake.loadDocument.mockReset();
  fake.createDocument.mockReset();
});

describe("challan actions", () => {
  it("marks it delivered, recording when and who signed", async () => {
    fake.findDocumentRow.mockResolvedValue(challan);
    fake.queue.push([{ id: "dc-1" }]);
    const res = await post({ action: "deliver", date: "2026-01-12", receivedBy: "Ravi" });
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("delivered");
    expect(fake.sets[0]).toMatchObject({
      status: "delivered",
      delivery: { deliveredOn: "2026-01-12", receivedBy: "Ravi", returnedOn: null, returnNote: null },
    });
  });

  it("refuses a delivery before the challan date or in the future", async () => {
    fake.findDocumentRow.mockResolvedValue(challan);
    expect((await post({ action: "deliver", date: "2026-01-09" })).status).toBe(400);
    expect((await post({ action: "deliver", date: "2099-01-01" })).status).toBe(400);
    expect(fake.sets).toEqual([]);
  });

  it("marks only a returnable challan returned", async () => {
    fake.findDocumentRow.mockResolvedValue({ ...challan, returnable: false });
    const refused = await post({ action: "return" });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toMatch(/not returnable/);

    fake.findDocumentRow.mockResolvedValue(challan);
    fake.queue.push([{ id: "dc-1" }]);
    const res = await post({ action: "return", note: "All 10 sheets back" });
    expect((await res.json()).status).toBe("returned");
    expect(fake.sets[0]).toMatchObject({ delivery: { returnedOn: todayIst(), returnNote: "All 10 sheets back" } });
  });

  it("undoes a return back to delivered when the goods had been delivered", async () => {
    fake.findDocumentRow.mockResolvedValue({
      ...challan,
      status: "returned",
      delivery: { deliveredOn: "2026-01-12", receivedBy: "Ravi", returnedOn: "2026-02-01", returnNote: null },
    });
    fake.queue.push([{ id: "dc-1" }]);
    const res = await post({ action: "reopen" });
    expect((await res.json()).status).toBe("delivered");
    expect(fake.sets[0]).toMatchObject({ delivery: { deliveredOn: "2026-01-12", returnedOn: null } });
  });

  it("reports a challan that changed meanwhile instead of overwriting it", async () => {
    fake.findDocumentRow.mockResolvedValue(challan);
    fake.queue.push([]);
    expect((await post({ action: "deliver" })).status).toBe(409);
  });

  it("does not deliver an invoice", async () => {
    fake.findDocumentRow.mockResolvedValue({ ...challan, docType: "invoice", status: "active" });
    expect((await post({ action: "deliver" })).status).toBe(400);
  });
});

describe("converting a challan", () => {
  const doc = (overrides: Partial<BillingDocument>): BillingDocument => ({
    ...sampleDocument(),
    id: "dc-1",
    docType: "delivery_challan",
    status: "delivered",
    number: "DC/26-27/0001",
    challanType: "supply_on_approval",
    returnable: true,
    customerId: "6b7a1f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    supplyType: "bill_of_supply",
    delivery: { deliveredOn: "2026-11-21", receivedBy: null, returnedOn: null, returnNote: null },
    ...overrides,
  });
  const run = () => convert(new NextRequest("http://localhost/api/billing/documents/dc-1/convert", { method: "POST" }), params);

  it("makes a bill of supply instead when the business has no GSTIN", async () => {
    fake.findDocumentRow.mockResolvedValue({ updatedAt: new Date() });
    fake.loadDocument.mockResolvedValue(doc({ seller: { ...sampleDocument().seller, gstin: null } }));
    fake.createDocument.mockResolvedValue("inv-9");
    expect((await run()).status).toBe(201);
    expect(fake.createDocument.mock.calls[0][2].supplyType).toBe("bill_of_supply");
  });

  it("makes a tax invoice from a delivered challan on approval, claiming the challan", async () => {
    const readAt = new Date("2026-11-21T10:00:00Z");
    fake.findDocumentRow.mockResolvedValue({ updatedAt: readAt });
    fake.loadDocument.mockResolvedValue(doc({}));
    fake.createDocument.mockResolvedValue("inv-9");
    const res = await run();
    expect(res.status).toBe(201);
    const [, type, input, options] = fake.createDocument.mock.calls[0];
    expect(type).toBe("invoice");
    expect(input).toMatchObject({ supplyType: "tax_invoice", challanType: null, reference: "DC/26-27/0001" });
    expect(options.source).toEqual({ id: "dc-1", readAt, docType: "delivery_challan", from: ["open", "delivered"] });
  });

  it("refuses a challan whose purpose is not a sale, or one already closed", async () => {
    fake.findDocumentRow.mockResolvedValue({ updatedAt: new Date() });
    fake.loadDocument.mockResolvedValue(doc({ challanType: "job_work" }));
    expect((await run()).status).toBe(400);
    fake.loadDocument.mockResolvedValue(doc({ status: "returned" }));
    expect((await run()).status).toBe(400);
    expect(fake.createDocument).not.toHaveBeenCalled();
  });
});
