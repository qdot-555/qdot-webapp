import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerBilling } from "@/lib/help/billing-answer";
import { matchItem, planInvoice, runInvoice, type CreateInvoicePlan } from "@/lib/help/invoice-action";
import { isOrderQuestion } from "@/lib/help/order-answer";
import { CustomFieldError, MAX_CUSTOM_VALUE_LENGTH, snapshotCustomFields } from "@/lib/billing/custom-fields";
import { fetchPinned } from "@/lib/billing/pdf";

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("order questions that start with what", () => {
  it("answers about the asker's own order", () => {
    for (const q of ["what is my order status", "what is the status of my last order", "which of my orders shipped"]) {
      expect(isOrderQuestion(q), q).toBe(true);
    }
  });

  it("still leaves questions about the app to the help index", () => {
    for (const q of ["what are the payment modes I can record", "what is a bill of supply", "who can see my payments"]) {
      expect(isOrderQuestion(q), q).toBe(false);
    }
  });
});

describe("plurals on the bill", () => {
  const item = (id: string, name: string) => ({
    id, type: "product", name, hsn: null, unit: null, taxRate: "18", sellingPrice: "10", priceIncludesTax: false,
  });

  it("finds an item from its plural without clipping the word", () => {
    const items = [item("t", "Tile"), item("b", "Box"), item("g", "Glass"), item("p", "Pipe")];
    expect(matchItem(items, "tiles")).toMatchObject({ id: "t" });
    expect(matchItem(items, "boxes")).toMatchObject({ id: "b" });
    expect(matchItem(items, "glass")).toMatchObject({ id: "g" });
    expect(matchItem(items, "pipes")).toMatchObject({ id: "p" });
  });
});

describe("kept custom fields", () => {
  it("holds a kept dropdown's value to the length limit", () => {
    const kept = [{ id: "cf_size", label: "Size", type: "dropdown" as const, value: "M", print: true }];
    expect(() =>
      snapshotCustomFields([], "document", { cf_size: "x".repeat(MAX_CUSTOM_VALUE_LENGTH + 1) }, { issuing: false, kept })
    ).toThrow(CustomFieldError);
    expect(snapshotCustomFields([], "document", { cf_size: "Removed choice" }, { issuing: false, kept })).toEqual([
      { ...kept[0], value: "Removed choice" },
    ]);
  });
});

describe("planning an invoice", () => {
  it("asks again rather than treating an unreadable catalogue as empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/billing/settings")) return json({ ok: true, canEdit: true, settings: {}, seller: {} });
        if (url.startsWith("/api/customers")) return json({ ok: true, customers: [] });
        return json({ error: "boom" }, 500);
      })
    );
    const plan = await planInvoice({ docType: "invoice", customer: "Ravi", lines: [{ name: "Cement", quantity: "1", price: "450" }] } as never);
    expect(plan).toMatchObject({ problem: expect.stringContaining("catalogue") });
  });
});

describe("saving an invoice for a new customer", () => {
  it("does not add the customer twice when the invoice fails and is tried again", async () => {
    const calls: string[] = [];
    let failDoc = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url === "/api/customers") return json({ customer: { id: "c1" } }, 201);
        if (failDoc) return json({ error: "Server busy" }, 500);
        return json({ id: "d1" }, 201);
      })
    );
    const plan = {
      kind: "create-invoice",
      docType: "invoice",
      customerId: null,
      customerName: "Ravi",
      newCustomer: { customerName: "Ravi" },
      body: {},
    } as unknown as CreateInvoicePlan;

    const first = await runInvoice(plan);
    expect(first.ok).toBe(false);
    expect(first.message).toContain("Ravi was added as a customer");

    failDoc = false;
    const second = await runInvoice(plan);
    expect(second.ok).toBe(true);
    expect(calls.filter((u) => u === "/api/customers")).toHaveLength(1);
  });
});

describe("unpaid totals", () => {
  it("reports the server's count and total, not just the rows sent", async () => {
    const doc = { id: "1", number: "INV/1", total: "100", netAdjustment: "0", amountPaid: "0", customer: { name: "A" }, dueDate: null };
    vi.stubGlobal("fetch", vi.fn(async () => json({ ok: true, documents: [doc], matched: { count: 742, due: "123456.00" } })));
    const answer = await answerBilling({ kind: "unpaid", overdueOnly: false });
    expect(answer.title).toBe("742 unpaid invoices · ₹1,23,456.00 due");
  });
});

describe("fetching a logo for the PDF", () => {
  it("connects to the checked address, whatever the name says now", async () => {
    const server = createServer((req, res) => {
      if (req.url === "/logo.png") {
        res.writeHead(200, { "content-type": "image/png" });
        res.end("PNG");
      } else {
        res.writeHead(302, { location: "http://169.254.169.254/" });
        res.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      // "logo.invalid" never resolves, so a response proves the pinned address was used.
      const got = await fetchPinned(new URL(`http://logo.invalid:${port}/logo.png`), { address: "127.0.0.1", family: 4 });
      expect(got).toMatchObject({ status: 200, contentType: "image/png" });
      expect(got?.body.toString()).toBe("PNG");
      expect(await fetchPinned(new URL(`http://logo.invalid:${port}/moved`), { address: "127.0.0.1", family: 4 })).toBeNull();
    } finally {
      server.close();
    }
  });
});
