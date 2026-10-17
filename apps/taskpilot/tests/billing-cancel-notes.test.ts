import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Cancelling an invoice against a note issued at the same moment: the check
 * for notes runs again inside the transaction, under the invoice's row lock.
 * Each awaited query takes the next result from `queue`.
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
  const db = {
    select: () => chain(),
    update: () => chain(),
    transaction: async (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { queue, db, findDocumentRow: vi.fn() };
});

vi.mock("@/data/store", () => ({ db: fake.db }));
vi.mock("@/lib/billing/server", async () => {
  const numbering = await import("@/lib/billing/numbering");
  const { NextResponse } = await import("next/server");
  return {
    BillingInputError: numbering.BillingInputError,
    billingError: (error: string, status: number) => NextResponse.json({ ok: false, error }, { status }),
    billingFailure: (e: unknown) =>
      NextResponse.json({ ok: false, error: (e as Error).message }, { status: e instanceof numbering.BillingInputError ? 400 : 500 }),
    finalizeDraft: vi.fn(),
    isUuid: () => true,
    findDocumentRow: fake.findDocumentRow,
    requireBillingContext: async () => ({
      ctx: { userId: "u1", orgId: "org-1", workspaceId: "ws-1", canEdit: true, canManage: true },
    }),
  };
});

import { POST } from "@/app/api/billing/documents/[id]/actions/route";

const invoice = { id: "inv-1", docType: "invoice", status: "active", amountPaid: "0", sourceDocumentId: null, adjustsDocumentId: null };

const cancel = () =>
  POST(new NextRequest("http://localhost/api/billing/documents/inv-1/actions", { method: "POST", body: JSON.stringify({ action: "cancel" }) }), {
    params: Promise.resolve({ id: "inv-1" }),
  });

beforeEach(() => {
  fake.queue.length = 0;
  fake.findDocumentRow.mockResolvedValue(invoice);
});

describe("cancelling an invoice", () => {
  it("cancels when no note is issued against it", async () => {
    fake.queue.push([], [{ id: "inv-1" }], []);
    const res = await cancel();
    expect(res.status).toBe(200);
  });

  it("refuses when a note was issued between the first check and the update", async () => {
    fake.queue.push([], [{ id: "inv-1" }], [{ docType: "credit_note", total: "100.00" }]);
    const res = await cancel();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Cancel the credit and debit notes on this invoice before cancelling it.");
  });
});
