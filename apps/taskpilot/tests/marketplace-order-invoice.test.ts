// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * A shop order's one draft invoice: the server side with the database faked
 * (each awaited query takes the next result from `queue`), and the order
 * page's button with fetch faked.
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
  const db = { select: start("select"), insert: start("insert"), update: start("update"), delete: start("delete") };
  return { queue, calls, db, createDocument: vi.fn(), push: vi.fn() };
});

vi.mock("@/data/store", () => ({ db: fake.db }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: fake.push }) }));
vi.mock("@/lib/billing/read", () => ({ loadBillingSettings: async () => DEFAULT_BILLING_SETTINGS }));
vi.mock("@/lib/billing/server", () => ({
  createDocument: fake.createDocument,
  loadCompany: async () => ({ gstStatus: "registered", registrations: [], reverseChargeAllowed: false }),
}));

vi.mock("@/lib/auth", () => ({
  getServerUser: async () => ({ id: "u1" }),
  getUserContext: async () => ({ activeWorkspace: { id: "ws-1", orgId: "org-1" } }),
}));

import { NextRequest } from "next/server";
import { PATCH as orderPatch } from "@/app/api/marketplace/orders/[orderId]/route";
import { DEFAULT_BILLING_SETTINGS } from "@/lib/billing/settings";
import { openOrderInvoice } from "@/lib/billing/order-invoice";
import type { BillingContext } from "@/lib/billing/server";
import type { Order } from "@/app/marketplace/shop/orders";
import OrderInvoice from "@/app/marketplace/shop/orders/[orderId]/OrderInvoice";

const ctx = { userId: "u1", orgId: "org-1", workspaceId: "ws-1", role: "member", canEdit: true, canManage: false } as BillingContext;

const orderRow = {
  id: "TP-20261017-AB12",
  orgId: "org-1",
  workspaceId: "ws-1",
  status: "placed",
  totalAmount: "1180.00",
  billingDocumentId: null,
  lines: [{ itemId: "i1", item: "Bottle", quantity: 1, unitCode: "PCS", unitTotal: 1180, taxable: 1000, tax: 180, total: 1180 }],
  deliveryAddress: { name: "Asha", phone: "", state: "Karnataka", line1: "12 MG Road", city: "Bengaluru", pincode: "560001" },
};

const updates = () => fake.calls.filter((c) => c.op === "set").map((c) => c.args[0]);

beforeEach(() => {
  fake.queue.length = 0;
  fake.calls.length = 0;
  fake.createDocument.mockReset();
  fake.push.mockReset();
});

describe("openOrderInvoice", () => {
  it("opens one draft for an order and links it", async () => {
    fake.createDocument.mockResolvedValue("doc-1");
    fake.queue.push([orderRow], [], []);
    await expect(openOrderInvoice(ctx, orderRow.id)).resolves.toEqual({ id: "doc-1", created: true });
    expect(fake.createDocument).toHaveBeenCalledTimes(1);
    const [, type, input, options] = fake.createDocument.mock.calls[0];
    expect(type).toBe("invoice");
    expect(input).toMatchObject({ draft: true, reference: orderRow.id, placeOfSupply: "29" });
    expect(options).toMatchObject({ sourceOrder: { id: orderRow.id, total: "1180.00" }, buyer: { name: "Asha" } });
    expect(updates()).toContainEqual(expect.objectContaining({ billingDocumentId: "doc-1" }));
  });

  it("returns the draft already opened on a second call, without making another", async () => {
    fake.queue.push([{ ...orderRow, billingDocumentId: "doc-1" }], [{ id: "doc-1" }]);
    await expect(openOrderInvoice(ctx, orderRow.id)).resolves.toEqual({ id: "doc-1", created: false });
    expect(fake.createDocument).not.toHaveBeenCalled();
    expect(updates()).toEqual([]);
  });

  it("settles two calls at once on the draft the other one opened", async () => {
    fake.createDocument.mockRejectedValue(Object.assign(new Error("duplicate key"), { code: "23505" }));
    fake.queue.push([orderRow], [], [], [{ id: "doc-raced" }]);
    await expect(openOrderInvoice(ctx, orderRow.id)).resolves.toEqual({ id: "doc-raced", created: false });
    expect(updates()).toContainEqual(expect.objectContaining({ billingDocumentId: "doc-raced" }));
  });

  it("refuses an order that was cancelled, or is not in this organization", async () => {
    fake.queue.push([{ ...orderRow, status: "cancelled" }]);
    await expect(openOrderInvoice(ctx, orderRow.id)).rejects.toThrow("A cancelled order cannot start an invoice.");
    fake.queue.push([]);
    await expect(openOrderInvoice(ctx, orderRow.id)).rejects.toThrow("That order was not found in this organization.");
    expect(fake.createDocument).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/marketplace/orders/[orderId]", () => {
  const patch = (body: unknown) =>
    orderPatch(
      new NextRequest("http://localhost/api/marketplace/orders/x", { method: "PATCH", body: JSON.stringify(body) }),
      { params: Promise.resolve({ orderId: orderRow.id }) }
    );

  it("cancels a placed order, and only a placed one", async () => {
    fake.queue.push([{ ...orderRow, status: "cancelled" }]);
    const res = await patch({ cancelReason: "Ordered by mistake" });
    expect(res.status).toBe(200);
    expect(updates()).toEqual([expect.objectContaining({ status: "cancelled", cancelReason: "Ordered by mistake" })]);
  });

  it("keeps the first cancel when the order is cancelled already", async () => {
    const first = { ...orderRow, status: "cancelled", cancelReason: "First" };
    fake.queue.push([], [first]);
    const res = await patch({ cancelReason: "Second" });
    expect(await res.json()).toMatchObject({ ok: true, order: { cancelReason: "First" } });
  });

  it("never sets an order back to placed", async () => {
    fake.queue.push([{ ...orderRow, status: "cancelled" }]);
    await patch({ status: "placed" });
    expect(updates()).toEqual([expect.objectContaining({ status: "cancelled" })]);
  });

  it("says not found for an order outside the organization", async () => {
    fake.queue.push([], []);
    expect((await patch({})).status).toBe(404);
  });
});

describe("the order page's invoice button", () => {
  const order: Order = {
    id: orderRow.id,
    placedAt: "2026-10-17T05:00:00.000Z",
    lines: orderRow.lines,
    totals: { items: 1, units: 1, taxable: 1000, tax: 180, total: 1180 },
    address: {
      id: "a1",
      name: "Asha",
      phone: "9876543210",
      pincode: "560001",
      line1: "12 MG Road",
      line2: "",
      landmark: "",
      city: "Bengaluru",
      state: "Karnataka",
      kind: "home",
      createdAt: "2026-10-01T00:00:00.000Z",
    },
    payment: { method: "cod", label: "Cash on delivery" },
  } as Order;

  const routes = new Map<string, (init?: RequestInit) => { status: number; body: unknown }>();
  const requests: Array<{ url: string; method: string }> = [];

  beforeEach(() => {
    routes.clear();
    requests.length = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      requests.push({ url, method });
      const handler = routes.get(`${method} ${url}`);
      const { status, body } = handler ? handler(init) : { status: 404, body: { ok: false, error: "Not found" } };
      return new Response(JSON.stringify(body), { status });
    });
  });

  const wrap = (node: ReactNode) =>
    createElement(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, node);
  const orderUrl = `/api/marketplace/orders/${orderRow.id}`;

  it("saves the order, opens its draft and goes to the editor", async () => {
    routes.set("GET /api/billing/settings", () => ({ status: 200, body: { ok: true, canEdit: true } }));
    routes.set(`POST /api/marketplace/orders`, () => ({ status: 201, body: { ok: true, order: { id: orderRow.id } } }));
    routes.set(`POST ${orderUrl}/invoice`, () => ({ status: 201, body: { ok: true, id: "doc-1", created: true } }));
    render(wrap(createElement(OrderInvoice, { order })));

    await userEvent.click(await screen.findByRole("button", { name: "Create invoice" }));
    await waitFor(() => expect(fake.push).toHaveBeenCalledWith("/billing/invoices/doc-1/edit"));
    const posts = requests.filter((r) => r.method === "POST").map((r) => r.url);
    expect(posts).toEqual(["/api/marketplace/orders", `${orderUrl}/invoice`]);
  });

  it("shows View invoice once the order has one", async () => {
    routes.set("GET /api/billing/settings", () => ({ status: 200, body: { ok: true, canEdit: true } }));
    routes.set(`GET ${orderUrl}`, () => ({
      status: 200,
      body: { ok: true, order: { id: orderRow.id, status: "placed", billingDocumentId: "doc-1" } },
    }));
    render(wrap(createElement(OrderInvoice, { order })));
    const link = await screen.findByRole("link", { name: "View invoice" });
    expect(link.getAttribute("href")).toBe("/billing/invoices/doc-1");
    expect(screen.queryByRole("button", { name: "Create invoice" })).toBeNull();
  });

  it("offers nothing to someone who cannot create invoices, or on a cancelled order", async () => {
    routes.set("GET /api/billing/settings", () => ({ status: 200, body: { ok: true, canEdit: false } }));
    const { unmount } = render(wrap(createElement(OrderInvoice, { order })));
    await waitFor(() => expect(requests.some((r) => r.url === "/api/billing/settings")).toBe(true));
    expect(screen.queryByRole("button", { name: "Create invoice" })).toBeNull();
    unmount();

    routes.set("GET /api/billing/settings", () => ({ status: 200, body: { ok: true, canEdit: true } }));
    render(wrap(createElement(OrderInvoice, { order: { ...order, status: "cancelled" } })));
    await waitFor(() => expect(requests.filter((r) => r.url === "/api/billing/settings").length).toBe(2));
    expect(screen.queryByRole("button", { name: "Create invoice" })).toBeNull();
  });
});
