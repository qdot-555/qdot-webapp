import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Route-level tests for /api/billing/documents/[id], with the session and the
 * database mocked. Each awaited query takes the next result from `queue`, in
 * the order the save runs them; every call is kept in `calls`.
 */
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

import { GET, PUT } from "@/app/api/billing/documents/[id]/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { createDocument } from "@/lib/billing/server";
import { GST_UNANSWERED_MESSAGE } from "@/lib/billing/registrations";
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

/** An invoice issued while the seller was in Karnataka (29). */
const issued = {
  id: DOC_ID,
  orgId: "org-1",
  workspaceId: "ws-1",
  docType: "invoice",
  status: "active",
  number: "OLD INV#1",
  fy: "2026-27",
  amountPaid: "0",
  placeOfSupply: "29",
  isInterstate: false,
  seller: { name: "Old Name", gstin: null, stateCode: "29", signatureUrl: null },
};

const body = (over: Record<string, unknown> = {}) => ({
  customerId: CUSTOMER_ID,
  issueDate: "2026-05-01",
  placeOfSupply: "29",
  lines: [{ name: "Item", quantity: "1", unitPrice: "1000", priceIncludesTax: false, discountPercent: "0", taxRate: "18" }],
  ...over,
});

/** A seller registered under GST in Karnataka. */
const REGISTERED = { gstNumber: "29AAAAA0000A1Z5" };

/**
 * What a save reads before its transaction: settings, customer, company
 * profile, org and GST registrations.
 */
function queueGather(billing: Record<string, unknown>, profile: Record<string, unknown> | null = REGISTERED) {
  fake.queue.push(
    [{ settings: { billing } }],
    [{ id: CUSTOMER_ID, customerName: "Buyer", companyName: null, gstin: null, removedAt: null }],
    profile ? [profile] : [],
    [{ name: "New Name" }],
    []
  );
}

const put = (payload: unknown) =>
  PUT(createMockRequest(`/api/billing/documents/${DOC_ID}`, { method: "PUT", body: payload }), params(DOC_ID));

beforeEach(() => {
  fake.queue.length = 0;
  fake.calls.length = 0;
});

describe("GET /api/billing/documents/[id]", () => {
  it("answers 404 for 36 dashes without asking the database", async () => {
    signedIn("member");
    const res = await GET(createMockRequest("/api/billing/documents/x"), params("-".repeat(36)));
    expect(res.status).toBe(404);
    expect(fake.calls).toEqual([]);
  });

  it("answers 404 for a real id that is not in the workspace", async () => {
    signedIn("member");
    fake.queue.push([]);
    const res = await GET(createMockRequest("/api/billing/documents/x"), params(DOC_ID));
    expect(res.status).toBe(404);
  });
});

describe("PUT /api/billing/documents/[id]", () => {
  it("refuses a member renumbering an issued document with 403", async () => {
    signedIn("member");
    queueGather({ stateCode: "27" });
    fake.queue.push([issued]);
    const res = await put(body({ customNumber: "NEW-1" }));
    expect(res.status).toBe(403);
    expect(fake.calls.some((c) => c.op === "update")).toBe(false);
  });

  it("saves an issued document under its old number and the seller it was issued with", async () => {
    signedIn("member");
    // Today the seller is in Maharashtra (27); the invoice keeps Karnataka (29).
    queueGather({ stateCode: "27" });
    fake.queue.push([issued], [], [{ paidOn: null }]);
    const res = await put(body({ customNumber: null }));
    expect(res.status).toBe(200);
    const set = fake.calls.find((c) => c.op === "set")?.args[0] as Record<string, unknown>;
    expect(set.seller).toMatchObject({ name: "Old Name", stateCode: "29" });
    expect(set).toMatchObject({ isInterstate: false, cgstTotal: "90.00", igstTotal: "0.00" });
  });

  it("refuses to edit an issued invoice that has a note issued against it", async () => {
    signedIn("member");
    queueGather({ stateCode: "29" });
    fake.queue.push([issued], [{ id: "cn-1", docType: "credit_note", total: "100.00" }]);
    const res = await put(body({ customNumber: null }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "OLD INV#1 has credit or debit notes against it, so it cannot be edited. Adjust it with another note."
    );
    expect(fake.calls.some((c) => c.op === "set")).toBe(false);
  });

  it("refuses a new place of supply on an issued invoice, which would change its tax", async () => {
    signedIn("member");
    queueGather({ stateCode: "29" });
    fake.queue.push([issued]);
    const res = await put(body({ placeOfSupply: "27" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/place of supply can't change/);
    expect(fake.calls.some((c) => c.op === "set")).toBe(false);
  });

  it("keeps the tax split of an issued invoice with no seller state, whatever the state is today", async () => {
    signedIn("member");
    // Issued as interstate before seller states were recorded; today's state
    // (29, the place of supply) would make it CGST + SGST.
    const legacy = { ...issued, isInterstate: true, seller: { name: "Old Name", gstin: null, signatureUrl: null } };
    queueGather({ stateCode: "29" });
    fake.queue.push([legacy], [], [{ paidOn: null }]);
    const res = await put(body({ customNumber: null }));
    expect(res.status).toBe(200);
    const set = fake.calls.find((c) => c.op === "set")?.args[0] as Record<string, unknown>;
    expect(set).toMatchObject({ isInterstate: true, igstTotal: "180.00", cgstTotal: "0.00" });
    expect((set.seller as { stateCode: unknown }).stateCode).toBeNull();
  });

  it("will not issue a draft while the seller's GST state is unknown, but saves it as a draft", async () => {
    signedIn("member");
    const draft = { ...issued, status: "draft", number: "DRAFT-ABCD1234" };
    // A GSTIN whose first two digits are no state.
    const noState = { gstNumber: "00AAAAA0000A1Z5" };
    queueGather({}, noState);
    fake.queue.push([draft]);
    const res = await put(body());
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/GST state is not set/);

    fake.calls.length = 0;
    queueGather({}, noState);
    fake.queue.push([draft]);
    expect((await put(body({ draft: true }))).status).toBe(200);
  });

  it("will not issue until the seller says whether they have a GSTIN, but saves it as a draft", async () => {
    signedIn("member");
    const draft = { ...issued, status: "draft", number: "DRAFT-ABCD1234" };
    queueGather({ stateCode: "29" }, null);
    fake.queue.push([draft]);
    const res = await put(body());
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(GST_UNANSWERED_MESSAGE);

    fake.calls.length = 0;
    queueGather({ stateCode: "29" }, null);
    fake.queue.push([draft]);
    expect((await put(body({ draft: true }))).status).toBe(200);
  });

  it("saves an unregistered seller's draft as a bill of supply with no tax", async () => {
    signedIn("member");
    const draft = { ...issued, status: "draft", number: "DRAFT-ABCD1234" };
    queueGather({ stateCode: "29" }, { gstNumber: null, companyFeatures: { enableGst: "false" } });
    fake.queue.push([draft]);
    const res = await put(body({ draft: true, supplyType: "tax_invoice" }));
    expect(res.status).toBe(200);
    const set = fake.calls.find((c) => c.op === "set")?.args[0] as Record<string, unknown>;
    expect(set).toMatchObject({
      supplyType: "bill_of_supply",
      taxTotal: "0.00",
      cgstTotal: "0.00",
      sgstTotal: "0.00",
      igstTotal: "0.00",
      total: "1000.00",
    });
  });

  it("refuses changing currency on an already-issued document", async () => {
    signedIn("member");
    queueGather({ stateCode: "29" });
    fake.queue.push([{ ...issued, currency: "INR", exchangeRate: "1" }]);
    const res = await put(body({ currency: "USD", exchangeRate: "90" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain("currency can't change");
  });
});

describe("converting a quotation", () => {
  const ctx = { userId: "user-1", orgId: "org-1", workspaceId: "ws-1", role: "member", canEdit: true, canManage: false } as const;
  const readAt = new Date("2026-05-01T10:00:00.000Z");

  it("claims only the copy that was read, and stops if it was saved since", async () => {
    queueGather({ stateCode: "29" });
    fake.queue.push([]); // the claim matches no row: changed, or converted already
    await expect(createDocument(ctx, "invoice", body(), { source: { id: DOC_ID, readAt, docType: "quotation", from: ["open"] } })).rejects.toThrow(
      "This quotation was changed or converted while it was being converted"
    );
    // The claim's WHERE names the version read (a drizzle SQL tree, so walk
    // it), compared in milliseconds: a quotation never edited has Postgres's
    // now() in microseconds, which would never equal the copy read. The time
    // goes in as ISO text, cast in SQL: postgres-js cannot send a Date bound
    // into raw sql, and the convert failed with a 500 when it did.
    const where = fake.calls.filter((c) => c.op === "where").at(-1);
    const seen = new Set<unknown>();
    const text: string[] = [];
    const names = (v: unknown): boolean => {
      if (v instanceof Date) throw new Error("a Date was bound into raw sql");
      if (v === readAt.toISOString()) return true;
      if (typeof v === "string") text.push(v);
      if (!v || typeof v !== "object" || seen.has(v)) return false;
      seen.add(v);
      return Object.values(v).map(names).some(Boolean);
    };
    expect(names(where?.args)).toBe(true);
    expect(text.join("")).toContain("date_trunc('milliseconds', ");
    expect(text.join("")).toContain("::timestamptz");
    expect(fake.calls.some((c) => c.op === "insert")).toBe(false);
  });
});
