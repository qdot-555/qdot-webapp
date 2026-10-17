// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// The seller's copy and its invoice have tests of their own in marketplace-order-invoice.
vi.mock("@/app/marketplace/shop/order-sync", () => ({
  saveOrder: vi.fn(async () => ({})),
  cancelSavedOrder: vi.fn(async () => undefined),
}));
vi.mock("@/app/marketplace/shop/orders/[orderId]/OrderInvoice", () => ({ default: () => null }));

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import type { DeliveryAddress } from "@/app/marketplace/shop/checkout/address";
import type { Order } from "@/app/marketplace/shop/orders";
import {
  distribution,
  isStars,
  parseRating,
  ratingFor,
  ratingSummary,
  ratingsFor,
  starsLabel,
  upsertRating,
  type Rating,
} from "@/app/marketplace/shop/ratings";
import { cancelOrder } from "@/app/marketplace/shop/orders-store";
import { canCancel, isCancelled, orderStatus } from "@/app/marketplace/shop/orders";
import OrderClient from "@/app/marketplace/shop/orders/[orderId]/OrderClient";
import ProductClient from "@/app/marketplace/shop/[id]/ProductClient";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();

const ORDERS_KEY = "taskpilot:marketplace:orders:v1";
const RATINGS_KEY = "taskpilot:marketplace:ratings:v1";

function rating(over: Partial<Rating> = {}): Rating {
  return {
    itemId: "id-1",
    orderId: "TP-20260904-A1B2",
    stars: 4,
    review: "",
    at: "2026-09-04T11:00:00.000Z",
    ...over,
  };
}

/* -- The maths, with no browser anywhere near it -------------------------- */

describe("isStars", () => {
  it("takes one to five, whole", () => {
    expect(isStars(1)).toBe(true);
    expect(isStars(5)).toBe(true);
    expect(isStars(0)).toBe(false);
    expect(isStars(6)).toBe(false);
    expect(isStars(4.5)).toBe(false);
    expect(isStars("4")).toBe(false);
  });
});

describe("ratingSummary", () => {
  it("is nothing at all for an item nobody has rated", () => {
    // Not zero. A zero would draw as an empty five-star row, which reads as a bad
    // review of something that has never been reviewed.
    expect(ratingSummary([], "id-1")).toBeNull();
    expect(ratingSummary([rating({ itemId: "id-2" })], "id-1")).toBeNull();
  });

  it("averages the stars to one decimal place, the way a shop prints it", () => {
    const rows = [
      rating({ orderId: "o1", stars: 5 }),
      rating({ orderId: "o2", stars: 4 }),
      rating({ orderId: "o3", stars: 4 }),
    ];
    expect(ratingSummary(rows, "id-1")).toEqual({ count: 3, average: 4.3 });
  });

  it("counts only the item asked about", () => {
    const rows = [rating(), rating({ itemId: "id-2", stars: 1 })];
    expect(ratingSummary(rows, "id-1")).toEqual({ count: 1, average: 4 });
  });
});

describe("starsLabel", () => {
  it("says the figure out for anyone who cannot see the stars", () => {
    expect(starsLabel(4.3)).toBe("4.3 out of 5");
    expect(starsLabel(5)).toBe("5.0 out of 5");
  });
});

describe("ratingsFor and ratingFor", () => {
  it("gives an item's ratings newest first", () => {
    const older = rating({ orderId: "o1", at: "2026-09-01T00:00:00.000Z" });
    const newer = rating({ orderId: "o2", at: "2026-09-05T00:00:00.000Z" });
    expect(ratingsFor([older, newer], "id-1").map((row) => row.orderId)).toEqual([
      "o2",
      "o1",
    ]);
  });

  it("finds the one written on a particular order, and only that one", () => {
    const rows = [rating({ orderId: "o1" }), rating({ orderId: "o2", stars: 2 })];
    expect(ratingFor(rows, "id-1", "o2")?.stars).toBe(2);
    expect(ratingFor(rows, "id-1", "o3")).toBeUndefined();
  });
});

describe("upsertRating", () => {
  it("replaces the buyer's own earlier rating of the same purchase", () => {
    const rows = upsertRating([rating({ stars: 2 })], rating({ stars: 5 }));
    expect(rows).toHaveLength(1);
    expect(rows[0].stars).toBe(5);
  });

  it("keeps a rating of the same item bought on a different order", () => {
    const rows = upsertRating(
      [rating({ orderId: "o1", stars: 2 })],
      rating({ orderId: "o2", stars: 5 })
    );
    expect(rows).toHaveLength(2);
  });

  it("leaves other items alone", () => {
    const rows = upsertRating([rating({ itemId: "id-2" })], rating());
    expect(rows).toHaveLength(2);
  });
});

describe("distribution", () => {
  it("counts each score, five first, keeping the empty ones", () => {
    const rows = [
      rating({ orderId: "o1", stars: 5 }),
      rating({ orderId: "o2", stars: 5 }),
      rating({ orderId: "o3", stars: 3 }),
    ];
    expect(distribution(rows, "id-1")).toEqual([
      { stars: 5, count: 2 },
      { stars: 4, count: 0 },
      { stars: 3, count: 1 },
      { stars: 2, count: 0 },
      { stars: 1, count: 0 },
    ]);
  });
});

describe("parseRating", () => {
  it("keeps a rating that was written properly", () => {
    expect(parseRating(rating())?.stars).toBe(4);
  });

  it("drops anything that is not one, rather than counting it", () => {
    expect(parseRating(null)).toBeNull();
    expect(parseRating({ itemId: "id-1", orderId: "o1" })).toBeNull();
    expect(parseRating({ itemId: "id-1", orderId: "o1", stars: 9 })).toBeNull();
    // No order behind it, so nothing earned the right to rate.
    expect(parseRating({ itemId: "id-1", stars: 4 })).toBeNull();
  });
});

/* -- Cancelling ----------------------------------------------------------- */

const SAVED: DeliveryAddress = {
  id: "addr-1",
  createdAt: "2026-09-01T00:00:00.000Z",
  name: "Asha Rao",
  phone: "9876543210",
  pincode: "560001",
  line1: "Flat 4B, Sunrise Apartments",
  line2: "MG Road",
  landmark: "",
  city: "Bengaluru",
  state: "Karnataka",
  kind: "home",
};

function placed(over: Partial<Order> = {}): Order {
  return {
    id: "TP-20260904-A1B2",
    placedAt: "2026-09-04T10:30:00.000Z",
    lines: [
      {
        itemId: "id-1",
        item: "Pipe",
        quantity: 2,
        unitCode: "NOS",
        unitTotal: 118,
        taxable: 200,
        tax: 36,
        total: 236,
      },
    ],
    totals: { items: 1, units: 2, taxable: 200, tax: 36, total: 236, saved: 0 },
    address: SAVED,
    payment: { method: "upi", label: "UPI", detail: "PhonePe" },
    status: "placed",
    ...over,
  };
}

function orders(): Order[] {
  return JSON.parse(window.localStorage.getItem(ORDERS_KEY) ?? "[]");
}

function ratings(): Rating[] {
  return JSON.parse(window.localStorage.getItem(RATINGS_KEY) ?? "[]");
}

function saveOrders(rows: Order[]) {
  window.localStorage.setItem(ORDERS_KEY, JSON.stringify(rows));
}

describe("order status", () => {
  it("reads an order written before cancelling existed as placed", () => {
    const old = placed();
    delete old.status;
    expect(orderStatus(old)).toBe("placed");
    expect(canCancel(old)).toBe(true);
  });

  it("will not cancel an order that is already off", () => {
    expect(canCancel(placed({ status: "cancelled" }))).toBe(false);
  });
});

describe("cancelOrder", () => {
  beforeEach(() => window.localStorage.clear());

  it("marks the order and dates it, rather than deleting the buyer's copy", () => {
    saveOrders([placed()]);

    expect(cancelOrder("TP-20260904-A1B2", "Ordered by mistake")).toBe(true);

    const [row] = orders();
    expect(row.status).toBe("cancelled");
    expect(row.cancelReason).toBe("Ordered by mistake");
    expect(row.cancelledAt).toBeTruthy();
    // Everything that was agreed is still there to read.
    expect(row.lines).toHaveLength(1);
    expect(row.totals.total).toBe(236);
  });

  it("keeps no reason at all when none was given", () => {
    saveOrders([placed()]);
    expect(cancelOrder("TP-20260904-A1B2")).toBe(true);
    expect(orders()[0].cancelReason).toBeUndefined();
  });

  it("refuses an order that is already cancelled, or one that is not there", () => {
    saveOrders([placed({ status: "cancelled" })]);
    expect(cancelOrder("TP-20260904-A1B2")).toBe(false);
    expect(cancelOrder("TP-19700101-ZZZZ")).toBe(false);
  });
});

/* -- The screens ---------------------------------------------------------- */

function records(): GoodsServiceRecord[] {
  return [
    {
      id: "id-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      item: "Pipe",
      type: "product",
      hsn: "7304",
      category: "Pipes",
      barcode: "",
      media: [],
      taxableValue: "100.00",
      tax: "18.00",
      invoiceValue: "118.00",
      total: "118.00",
      sellingPrice: "",
      taxRate: "18",
      primaryUnit: "NOS",
      // Promoted, so the item a buyer rated is one they could reach.
      showInOnlineStore: true,
    } as GoodsServiceRecord,
  ];
}

describe("rating from an order", () => {
  beforeEach(() => window.localStorage.clear());

  it("saves the stars on the first click, against the order they came from", async () => {
    const user = userEvent.setup();
    saveOrders([placed()]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    await user.click(screen.getByRole("button", { name: "4 stars for Pipe" }));

    await waitFor(() => expect(ratings()).toHaveLength(1));
    expect(ratings()[0]).toMatchObject({
      itemId: "id-1",
      orderId: "TP-20260904-A1B2",
      stars: 4,
      review: "",
    });
  });

  it("keeps the stars when a review is written afterwards", async () => {
    const user = userEvent.setup();
    saveOrders([placed()]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    await user.click(screen.getByRole("button", { name: "5 stars for Pipe" }));
    await user.click(screen.getByRole("button", { name: /Write a review/ }));
    await user.type(
      screen.getByLabelText("Your review of Pipe"),
      "Thicker than I expected, in a good way."
    );
    await user.click(screen.getByRole("button", { name: "Save review" }));

    await waitFor(() =>
      expect(ratings()[0].review).toBe("Thicker than I expected, in a good way.")
    );
    expect(ratings()[0].stars).toBe(5);
  });

  it("takes the rating back when the star already on is clicked again", async () => {
    const user = userEvent.setup();
    saveOrders([placed()]);
    window.localStorage.setItem(RATINGS_KEY, JSON.stringify([rating({ stars: 3 })]));
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    await user.click(screen.getByRole("button", { name: "3 stars for Pipe" }));

    await waitFor(() => expect(ratings()).toEqual([]));
  });

  it("has nothing to rate on an order that was called off", () => {
    saveOrders([placed({ status: "cancelled", cancelledAt: "2026-09-05T00:00:00.000Z" })]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    expect(screen.queryByText("Rate what you bought")).toBeNull();
  });
});

describe("cancelling from the order page", () => {
  beforeEach(() => window.localStorage.clear());

  it("asks first, and cancels with the reason the buyer picked", async () => {
    const user = userEvent.setup();
    saveOrders([placed()]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    await user.click(screen.getByRole("button", { name: /Cancel order/ }));
    // Still placed: the dialog is a question, not the action.
    expect(orders()[0].status).toBe("placed");

    await user.click(screen.getByRole("radio", { name: "Ordered by mistake" }));
    await user.click(screen.getByRole("button", { name: "Cancel the order" }));

    await waitFor(() => expect(orders()[0].status).toBe("cancelled"));
    expect(orders()[0].cancelReason).toBe("Ordered by mistake");
  });

  it("leaves the order alone when the buyer backs out", async () => {
    const user = userEvent.setup();
    saveOrders([placed()]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    await user.click(screen.getByRole("button", { name: /Cancel order/ }));
    await user.click(screen.getByRole("button", { name: "Keep the order" }));

    expect(orders()[0].status).toBe("placed");
  });

  it("says the order is off, why, and that nothing is owed", () => {
    saveOrders([
      placed({
        status: "cancelled",
        cancelledAt: "2026-09-05T09:00:00.000Z",
        cancelReason: "Found it cheaper elsewhere",
      }),
    ]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    expect(screen.getByRole("heading", { name: "Order cancelled" })).toBeTruthy();
    expect(screen.getByText(/Found it cheaper elsewhere/)).toBeTruthy();
    // Said in the banner and again beside the payment method.
    expect(screen.getAllByText(/nothing was charged/i).length).toBe(2);
    // And it cannot be cancelled twice.
    expect(screen.queryByRole("button", { name: /Cancel order/ })).toBeNull();
  });
});

describe("ratings on the product page", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await seedItems(records());
  });

  it("shows no stars at all, and says why, until a buyer has rated it", () => {
    render(createElement(ProductClient, { id: "id-1" }));

    expect(screen.getByText("No ratings yet")).toBeTruthy();
    expect(screen.queryByLabelText(/out of 5/)).toBeNull();
  });

  it("shows the average, the count and what the buyer wrote once there is one", () => {
    window.localStorage.setItem(
      RATINGS_KEY,
      JSON.stringify([
        rating({ orderId: "o1", stars: 5, review: "Exactly as described." }),
        rating({ orderId: "o2", stars: 4 }),
      ])
    );
    render(createElement(ProductClient, { id: "id-1" }));

    const reviews = within(screen.getByLabelText("Ratings and reviews"));
    expect(reviews.getByText("4.5")).toBeTruthy();
    expect(reviews.getByText("2 ratings")).toBeTruthy();
    expect(reviews.getByText("Exactly as described.")).toBeTruthy();
    expect(screen.getAllByLabelText("4.5 out of 5").length).toBeGreaterThan(0);
  });
});
