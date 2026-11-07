import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Who may do what in billing, route by route: a viewer only looks; a member
 * creates, edits, issues and takes payments; only owners and admins cancel,
 * delete payments, renumber and change settings. The session and database are
 * mocked; each awaited query takes the next result from `queue`.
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

import { POST as createDocument } from "@/app/api/billing/documents/route";
import { PUT as editDocument } from "@/app/api/billing/documents/[id]/route";
import { POST as documentAction } from "@/app/api/billing/documents/[id]/actions/route";
import { POST as convertQuotation } from "@/app/api/billing/documents/[id]/convert/route";
import { POST as recordPayment } from "@/app/api/billing/documents/[id]/payments/route";
import { DELETE as deletePayment } from "@/app/api/billing/payments/[id]/route";
import { PUT as setNextNumber } from "@/app/api/billing/series/route";
import { PUT as saveSettings } from "@/app/api/billing/settings/route";
import { getServerUser, getUserContext } from "@/lib/auth";
import { createMockRequest } from "./helpers/request";

type Role = "owner" | "admin" | "member" | "viewer";
const ID = "00000000-0000-4000-8000-0000000000d1";
const params = { params: Promise.resolve({ id: ID }) };
const invoice = { id: ID, orgId: "org-1", workspaceId: "ws-1", docType: "invoice", status: "active", amountPaid: "0" };

function signedIn(role: Role) {
  vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as Awaited<ReturnType<typeof getServerUser>>);
  vi.mocked(getUserContext).mockResolvedValue({
    activeWorkspace: { id: "ws-1", type: "organization", orgId: "org-1", role },
  } as unknown as Awaited<ReturnType<typeof getUserContext>>);
}

const req = (url: string, method: string, body?: unknown) => createMockRequest(url, { method, body });
const wrote = () => fake.calls.some((c) => c.op === "insert" || c.op === "update" || c.op === "delete");

/** Each write, and the least role allowed to make it. */
const WRITES: { name: string; least: "member" | "admin"; run: () => Promise<Response> }[] = [
  { name: "create a document", least: "member", run: () => createDocument(req("/api/billing/documents?type=invoice", "POST", {})) },
  { name: "edit a document", least: "member", run: () => editDocument(req(`/api/billing/documents/${ID}`, "PUT", {}), params) },
  { name: "convert a quotation", least: "member", run: () => convertQuotation(req(`/api/billing/documents/${ID}/convert`, "POST"), params) },
  { name: "record a payment", least: "member", run: () => recordPayment(req(`/api/billing/documents/${ID}/payments`, "POST", {}), params) },
  {
    name: "issue a draft",
    least: "member",
    run: () => {
      fake.queue.push([{ ...invoice, status: "draft" }]);
      return documentAction(req(`/api/billing/documents/${ID}/actions`, "POST", { action: "issue" }), params);
    },
  },
  {
    name: "cancel an invoice",
    least: "admin",
    run: () => {
      fake.queue.push([invoice]);
      return documentAction(req(`/api/billing/documents/${ID}/actions`, "POST", { action: "cancel" }), params);
    },
  },
  { name: "delete a payment", least: "admin", run: () => deletePayment(req(`/api/billing/payments/${ID}`, "DELETE"), params) },
  { name: "set the next number", least: "admin", run: () => setNextNumber(req("/api/billing/series", "PUT", {})) },
  { name: "change billing settings", least: "admin", run: () => saveSettings(req("/api/billing/settings", "PUT", {})) },
];

beforeEach(() => {
  fake.queue.length = 0;
  fake.calls.length = 0;
  vi.clearAllMocks();
});

describe("billing permissions", () => {
  it.each(WRITES)("a viewer cannot $name, and nothing is written", async ({ run }) => {
    signedIn("viewer");
    const res = await run();
    expect(res.status).toBe(403);
    expect(wrote()).toBe(false);
  });

  it.each(WRITES.filter((w) => w.least === "admin"))("a member cannot $name", async ({ run }) => {
    signedIn("member");
    const res = await run();
    expect(res.status).toBe(403);
    expect(wrote()).toBe(false);
  });

  it.each(WRITES.filter((w) => w.least === "member"))("a member gets past the role check to $name", async ({ run }) => {
    signedIn("member");
    const res = await run();
    // The empty body or missing row fails later, but not on the role.
    expect(res.status).not.toBe(403);
  });

  it.each(WRITES.filter((w) => w.least === "admin"))("an admin gets past the role check to $name", async ({ run }) => {
    signedIn("admin");
    const res = await run();
    expect(res.status).not.toBe(403);
  });

  it("someone signed out gets 401 and nothing is read", async () => {
    vi.mocked(getServerUser).mockResolvedValue(null);
    const res = await WRITES[0].run();
    expect(res.status).toBe(401);
    expect(fake.calls).toEqual([]);
  });
});
