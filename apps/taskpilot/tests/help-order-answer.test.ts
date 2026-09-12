import { describe, expect, it } from "vitest";
import { answerAboutOrders, isOrderQuestion } from "@/lib/help/order-answer";
import { HELP_TOPICS } from "@/lib/help/registry";
import type { Order } from "@/app/marketplace/shop/orders";

const placed: Order = {
  id: "TP-20260910-A1B2",
  placedAt: "2026-09-10T06:30:00.000Z",
  lines: [
    {
      itemId: "i1",
      item: "Ledger book",
      quantity: 2,
      unitCode: "NOS",
      unitTotal: 118,
      taxable: 200,
      tax: 36,
      total: 236,
    },
  ],
  totals: { items: 1, units: 2, taxable: 200, tax: 36, total: 236 },
  address: {
    id: "a1",
    name: "Shashidhara",
    line1: "12 Main Road",
    line2: "",
    landmark: "",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    phone: "9876543210",
  } as Order["address"],
  payment: { method: "upi", label: "UPI", detail: "PhonePe" },
  status: "placed",
};

const cancelled: Order = {
  ...placed,
  id: "TP-20260901-C3D4",
  placedAt: "2026-09-01T06:30:00.000Z",
  status: "cancelled",
  cancelledAt: "2026-09-02T06:30:00.000Z",
  cancelReason: "Ordered by mistake",
};

const value = (answer: { rows: { label: string; value: string }[] }, label: string) =>
  answer.rows.find((row) => row.label === label)?.value;

describe("isOrderQuestion", () => {
  it("catches the ways people ask for their own paperwork", () => {
    for (const question of [
      "give me the invoice for this",
      "invoice",
      "payment details",
      "show my last order",
      "what did i pay with",
      "my orders",
      "order details",
      "TP-20260910-A1B2",
      "receipt for my latest purchase",
      "how much was my last order",
    ]) {
      expect(isOrderQuestion(question), question).toBe(true);
    }
  });

  it("leaves questions about how the app works to the help index", () => {
    for (const question of [
      "how do i pay for an order",
      "how do i place an order",
      "where do i see my orders",
      "can i cancel an order",
      "why is my item missing from the shop",
      "how is tax shown",
      "hi",
    ]) {
      expect(isOrderQuestion(question), question).toBe(false);
    }
  });

  it("does not swallow the written help topics", () => {
    // Every one of these has a written answer already; the lookup must not
    // intercept them and reply with somebody's order instead.
    for (const topic of HELP_TOPICS) {
      expect(isOrderQuestion(topic.question), topic.question).toBe(false);
    }
  });
});

describe("answerAboutOrders", () => {
  it("reads the figures off the newest order", () => {
    const answer = answerAboutOrders("give me the invoice for this", [
      placed,
      cancelled,
    ])!;

    expect(answer.title).toBe("Order TP-20260910-A1B2");
    expect(value(answer, "Taxable value")).toBe("₹200.00");
    expect(value(answer, "Tax")).toBe("₹36.00");
    expect(value(answer, "Total")).toBe("₹236.00");
    expect(value(answer, "2 × Ledger book")).toBe("₹236.00");
    expect(value(answer, "Payment chosen")).toBe("UPI — PhonePe");
    expect(value(answer, "Status")).toBe("Placed");
    expect(value(answer, "Deliver to")).toBe("Shashidhara, Bengaluru 560001");
    expect(answer.href).toBe("/marketplace/shop/orders/TP-20260910-A1B2");
  });

  it("says what the figures are not", () => {
    const answer = answerAboutOrders("payment details", [placed])!;
    // The two claims the app cannot make: that this is a tax invoice, and that
    // any money changed hands.
    expect(answer.note).toContain("not a tax invoice");
    expect(answer.note).toContain("no payment gateway");
  });

  it("does not offer a delivery date for a cancelled order", () => {
    const answer = answerAboutOrders("my last order", [cancelled])!;
    expect(value(answer, "Status")).toBe("Cancelled — Ordered by mistake");
    expect(value(answer, "Expected by")).toBeUndefined();
    expect(answer.note).not.toContain("estimate, not a courier");
  });

  it("finds an order by the number the shop gave it", () => {
    const answer = answerAboutOrders("invoice for tp-20260901-c3d4", [
      placed,
      cancelled,
    ])!;
    expect(answer.title).toBe("Order TP-20260901-C3D4");
  });

  it("says plainly when no order carries that number", () => {
    const answer = answerAboutOrders("invoice for TP-20991231-ZZZZ", [placed])!;
    expect(answer.title).toBe("No order numbered TP-20991231-ZZZZ");
    expect(answer.rows).toEqual([]);
    expect(answer.href).toBe("/marketplace/shop/orders");
  });

  it("lists them all when asked for the lot", () => {
    const answer = answerAboutOrders("show me all my orders", [placed, cancelled])!;
    expect(answer.title).toBe("2 orders in this browser");
    expect(answer.rows).toHaveLength(2);
    expect(answer.rows[1].value).toContain("cancelled");
  });

  it("says how many it is not showing, so the count is not a lie", () => {
    // The title states the real number. A list of ten under a title saying
    // nineteen reads as "you have ten orders" unless it says otherwise.
    const many = Array.from({ length: 19 }, (_, index) => ({
      ...placed,
      id: `TP-2026090${index % 10}-X${index}`,
    }));
    const answer = answerAboutOrders("show me all my orders", many)!;

    expect(answer.title).toBe("19 orders in this browser");
    expect(answer.rows).toHaveLength(10);
    expect(answer.note).toContain("Showing the 10 most recent — 9 older ones are");
  });

  it("says nothing about older orders when it is showing them all", () => {
    const answer = answerAboutOrders("show me all my orders", [placed, cancelled])!;
    expect(answer.note).not.toContain("Showing the");
  });

  it("does not pretend an order exists", () => {
    const answer = answerAboutOrders("give me the invoice for this", [])!;
    expect(answer.title).toBe("No orders in this browser");
    expect(answer.note).toContain("Nothing has been ordered from this browser");
  });

  it("stands aside for a question about the app", () => {
    expect(answerAboutOrders("how do i create a board", [placed])).toBeNull();
  });
});
