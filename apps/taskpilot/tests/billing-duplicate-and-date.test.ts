import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => {
  const queue: unknown[][] = [];
  const calls: { op: string; args: unknown[] }[] = [];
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
            calls.push({ op: String(prop), args });
            return proxy;
          };
        },
      }
    );
    return proxy;
  };
  const start =
    (op: string) =>
    (...args: unknown[]) => {
      calls.push({ op, args });
      return chain();
    };
  const db: Record<string, unknown> = {
    select: start("select"),
    insert: start("insert"),
    update: start("update"),
    delete: start("delete"),
    execute: async () => [],
  };
  db.transaction = async (fn: (tx: unknown) => unknown) => fn(db);
  return { queue, calls, db };
});

vi.mock("@/data/store", () => ({ db: fake.db }));
vi.mock("@/lib/auth", () => ({ getServerUser: vi.fn(), getUserContext: vi.fn() }));

import { POST as duplicateRoute } from "@/app/api/billing/documents/[id]/duplicate/route";
import { PATCH as dateRoute } from "@/app/api/billing/documents/[id]/date/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { createMockRequest } from "./helpers/request";

const DOC_ID = "00000000-0000-4000-8000-0000000000d1";
const CUSTOMER_ID = "00000000-0000-4000-8000-0000000000c1";

function signedIn(role: "owner" | "admin" | "member" | "viewer") {
  vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as Awaited<ReturnType<typeof getServerUser>>);
  vi.mocked(getUserContext).mockResolvedValue({
    activeWorkspace: { id: "ws-1", type: "organization", orgId: "org-1", role },
  } as unknown as Awaited<ReturnType<typeof getUserContext>>);
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

const sampleDoc = {
  id: DOC_ID,
  orgId: "org-1",
  workspaceId: "ws-1",
  docType: "invoice",
  status: "active",
  number: "INV/2026-27/001",
  fy: "2026-27",
  sequence: 1,
  issueDate: "2026-06-15",
  dueDate: "2026-07-15",
  customerId: CUSTOMER_ID,
  customer: { id: CUSTOMER_ID, name: "Acme Corp", gstin: null },
  seller: { name: "Seller Co", gstin: null, stateCode: "29", signatureUrl: null },
  placeOfSupply: "29",
  isInterstate: false,
  supplyType: "tax_invoice",
  gstRegistrationId: null,
  lutReference: null,
  reference: "PO-1234",
  notes: "Standard terms",
  terms: "Net 30",
  subtotal: "1000.00",
  discountTotal: "0.00",
  taxableTotal: "1000.00",
  cgstTotal: "90.00",
  sgstTotal: "90.00",
  igstTotal: "0.00",
  taxTotal: "180.00",
  roundOff: "0.00",
  extraDiscount: "0.00",
  charges: [],
  expenses: [],
  transport: null,
  total: "1180.00",
  amountPaid: "0.00",
  sourceDocumentId: null,
  adjustsDocumentId: null,
  customFields: {},
  prefixId: null,
  suffixId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  lines: [
    {
      id: "line-1",
      name: "Consulting",
      quantity: "1",
      unitPrice: "1000.00",
      taxRate: "18.00",
      amount: "1000.00",
      priceIncludesTax: false,
      discountPercent: "0",
      cessRate: "0",
      customFields: {},
    },
  ],
  adjustments: [],
};

beforeEach(() => {
  fake.queue.length = 0;
  fake.calls.length = 0;
});

describe("POST /api/billing/documents/[id]/duplicate", () => {
  it("rejects viewers with 403", async () => {
    signedIn("viewer");
    const res = await duplicateRoute(createMockRequest(`/api/billing/documents/${DOC_ID}/duplicate`, { method: "POST" }), params(DOC_ID));
    expect(res.status).toBe(403);
  });

  it("returns 404 if source document not found", async () => {
    signedIn("member");
    // loadDocument -> findDocumentRow returns empty
    fake.queue.push([]);
    const res = await duplicateRoute(createMockRequest(`/api/billing/documents/${DOC_ID}/duplicate`, { method: "POST" }), params(DOC_ID));
    expect(res.status).toBe(404);
  });

  it("refuses to duplicate credit notes directly", async () => {
    signedIn("member");
    // loadDocument returns credit_note
    fake.queue.push([{ ...sampleDoc, docType: "credit_note" }], sampleDoc.lines, []);
    const res = await duplicateRoute(createMockRequest(`/api/billing/documents/${DOC_ID}/duplicate`, { method: "POST" }), params(DOC_ID));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/Credit and debit notes cannot be duplicated directly/);
  });

  it("duplicates an issued invoice into a new issued invoice with the next number and today's date", async () => {
    signedIn("member");
    // 1. findDocumentRow (row)
    fake.queue.push([sampleDoc]);
    // 2. lines query
    fake.queue.push(sampleDoc.lines);
    // 3. payments query
    fake.queue.push([]);
    // 4. related query
    fake.queue.push([]);
    // 5. loadBillingSettings in loadDocument
    fake.queue.push([{ settings: { billing: { defaultDueDays: 15 } } }]);
    // 6. loadBillingSettings for duplicate route
    fake.queue.push([{ settings: { billing: { defaultDueDays: 15 } } }]);
    // 7. gather in createDocument: settings, customer, company profile, org, registrations
    fake.queue.push(
      [{ settings: { billing: {} } }],
      [{ id: CUSTOMER_ID, customerName: "Acme Corp", companyName: null, gstin: null }],
      [{ gstNumber: "29AAAAA0000A1ZY" }],
      [{ name: "Seller Co" }],
      []
    );
    // 8. The source was issued, so the copy is issued too and takes the next number:
    //    the series counter (the advisory lock is an execute, not a queued query), then
    //    the check that the number is free, and the legacy counter the default series
    //    keeps in step.
    fake.queue.push([{ lastValue: 2 }], [], []);
    // 9. createDocument insert returning id, then its lines
    const newId = "00000000-0000-4000-8000-0000000000d2";
    fake.queue.push([{ id: newId }], []);
    // 10. The route reads the new number back for the toast.
    fake.queue.push([{ number: "INV/26-27/0002" }]);

    const res = await duplicateRoute(createMockRequest(`/api/billing/documents/${DOC_ID}/duplicate`, { method: "POST" }), params(DOC_ID));
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean; id: string };
    expect(body.ok).toBe(true);
    expect(body.id).toBe(newId);

    // The document insert: issued, numbered from the series, dated today.
    const inserted = fake.calls
      .filter((c) => c.op === "values")
      .map((c) => c.args[0] as Record<string, unknown>)
      .find((v) => v.docType === "invoice" && "status" in v);
    expect(inserted?.status).toBe("active");
    expect(inserted?.number).toMatch(/\/0002$/);
    expect(inserted?.sequence).toBe(2);
    expect(inserted?.customerId).toBe(CUSTOMER_ID);
  });
});

describe("PATCH /api/billing/documents/[id]/date", () => {
  it("rejects viewers with 403", async () => {
    signedIn("viewer");
    const res = await dateRoute(
      createMockRequest(`/api/billing/documents/${DOC_ID}/date`, {
        method: "PATCH",
        body: { issueDate: "2026-06-20" },
      }),
      params(DOC_ID)
    );
    expect(res.status).toBe(403);
  });

  it("returns 400 when dueDate is before issueDate", async () => {
    signedIn("member");
    const res = await dateRoute(
      createMockRequest(`/api/billing/documents/${DOC_ID}/date`, {
        method: "PATCH",
        body: { issueDate: "2026-06-20", dueDate: "2026-06-10" },
      }),
      params(DOC_ID)
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/Due date cannot be before the issue date/);
  });

  it("returns 400 when moving an issued document outside its FY", async () => {
    signedIn("member");
    // Document is in FY 2026-27 (Apr 2026 - Mar 2027)
    fake.queue.push([{ id: DOC_ID, number: "INV/2026-27/001", docType: "invoice", status: "active", fy: "2026-27" }]);
    const res = await dateRoute(
      createMockRequest(`/api/billing/documents/${DOC_ID}/date`, {
        method: "PATCH",
        body: { issueDate: "2027-05-01" }, // FY 2027-28
      }),
      params(DOC_ID)
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/belongs to FY 2026-27/);
  });

  it("returns 400 when new issue date is after an existing payment", async () => {
    signedIn("member");
    fake.queue.push(
      [{ id: DOC_ID, number: "INV/2026-27/001", docType: "invoice", status: "active", fy: "2026-27" }],
      [{ paidOn: "2026-06-10" }] // First payment was on June 10
    );
    const res = await dateRoute(
      createMockRequest(`/api/billing/documents/${DOC_ID}/date`, {
        method: "PATCH",
        body: { issueDate: "2026-06-15" }, // Issue date after payment
      }),
      params(DOC_ID)
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/payment on this invoice is dated before the new invoice date/);
  });

  it("updates date successfully for an issued invoice within the same FY", async () => {
    signedIn("member");
    fake.queue.push(
      [{ id: DOC_ID, number: "INV/2026-27/001", docType: "invoice", status: "active", fy: "2026-27" }],
      [{ paidOn: "2026-07-01" }], // payment after new date
      [{ issueDate: null }] // no active notes
    );
    const res = await dateRoute(
      createMockRequest(`/api/billing/documents/${DOC_ID}/date`, {
        method: "PATCH",
        body: { issueDate: "2026-06-20", dueDate: "2026-07-20" },
      }),
      params(DOC_ID)
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; issueDate: string; dueDate: string };
    expect(body.ok).toBe(true);
    expect(body.issueDate).toBe("2026-06-20");
    expect(body.dueDate).toBe("2026-07-20");

    const updateCall = fake.calls.find((c) => c.op === "update");
    expect(updateCall).toBeDefined();
  });
});
