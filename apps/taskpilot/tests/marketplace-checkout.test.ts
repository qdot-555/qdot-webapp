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

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

/**
 * The two lookups the form offers, stubbed. Both hit somebody else's service, and
 * neither is required to fill the form in, so a test says what came back rather
 * than waiting on a network.
 */
vi.mock("@/app/marketplace/shop/checkout/geo", () => ({
  lookupPincode: vi.fn(async (pincode: string) =>
    pincode === "560001"
      ? {
          pincode,
          city: "Bengaluru",
          state: "Karnataka",
          areas: ["Bangalore GPO", "Vidhana Soudha"],
        }
      : null
  ),
  locateAddress: vi.fn(async () => ({
    line2: "MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
  })),
}));

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import type { Order } from "@/app/marketplace/shop/orders";
import type { DeliveryAddress } from "@/app/marketplace/shop/checkout/address";
import { locateAddress } from "@/app/marketplace/shop/checkout/geo";
import CheckoutClient from "@/app/marketplace/shop/checkout/CheckoutClient";
import OrderClient from "@/app/marketplace/shop/orders/[orderId]/OrderClient";
import OrdersClient from "@/app/marketplace/shop/orders/OrdersClient";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();

const CART_KEY = "taskpilot:marketplace:cart:v1";
const ADDRESSES_KEY = "taskpilot:marketplace:addresses:v1";
const ORDERS_KEY = "taskpilot:marketplace:orders:v1";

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
      // Promoted, or the shop would have nothing to check out.
      showInOnlineStore: true,
    } as GoodsServiceRecord,
  ];
}

/** A catalogue with one priced item, and a cart holding some of it. */
function seed(quantity = 2) {
  window.localStorage.setItem(CART_KEY, JSON.stringify({ "id-1": quantity }));
  return seedItems(records());
}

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

function saveAddresses(rows: DeliveryAddress[]) {
  window.localStorage.setItem(ADDRESSES_KEY, JSON.stringify(rows));
}

function addresses(): DeliveryAddress[] {
  return JSON.parse(window.localStorage.getItem(ADDRESSES_KEY) ?? "[]");
}

function orders(): Order[] {
  return JSON.parse(window.localStorage.getItem(ORDERS_KEY) ?? "[]");
}

function cart(): Record<string, number> {
  return JSON.parse(window.localStorage.getItem(CART_KEY) ?? "{}");
}

/** Fill the address form the way a buyer would, PIN code and all. */
async function fillAddress(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Full name"), "Asha Rao");
  await user.type(screen.getByLabelText("Mobile number"), "9876543210");
  await user.type(screen.getByLabelText("PIN code"), "560001");
  // The PIN fills the city and the state, so neither is typed.
  await waitFor(() =>
    expect((screen.getByLabelText("City or town") as HTMLInputElement).value).toBe(
      "Bengaluru"
    )
  );
  await user.type(
    screen.getByLabelText("Flat, house or building"),
    "Flat 4B, Sunrise Apartments"
  );
  await user.type(screen.getByLabelText("Area, street or village"), "MG Road");
}

describe("checkout", () => {
  beforeEach(() => {
    window.localStorage.clear();
    push.mockClear();
  });

  it("opens on the address form when nothing has been saved", async () => {
    await seed();
    render(createElement(CheckoutClient));

    expect(screen.getByLabelText("Full name")).toBeTruthy();
    expect(
      within(screen.getByLabelText("Order summary")).queryByText("Pipe")
    ).toBeNull();
  });

  it("will not move on until the address is one a courier could use", async () => {
    const user = userEvent.setup();
    await seed();
    render(createElement(CheckoutClient));

    await user.click(screen.getByRole("button", { name: "Save and deliver here" }));

    expect(screen.getByText("Enter a 10-digit mobile number")).toBeTruthy();
    expect(screen.getByText("Enter a 6-digit PIN code")).toBeTruthy();
    // Still on step one, so nothing was saved.
    expect(addresses()).toEqual([]);
  });

  it("fills the city and state from the PIN code", async () => {
    const user = userEvent.setup();
    await seed();
    render(createElement(CheckoutClient));

    await user.type(screen.getByLabelText("PIN code"), "560001");

    await waitFor(() =>
      expect((screen.getByLabelText("City or town") as HTMLInputElement).value).toBe(
        "Bengaluru"
      )
    );
    expect((screen.getByLabelText("State") as HTMLSelectElement).value).toBe(
      "Karnataka"
    );
  });

  it("fills most of the form from the buyer's location when they ask it to", async () => {
    const user = userEvent.setup();
    await seed();
    render(createElement(CheckoutClient));

    await user.click(
      screen.getByRole("button", { name: /Use my current location/ })
    );

    await waitFor(() => expect(locateAddress).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Area, street or village") as HTMLInputElement).value
      ).toBe("MG Road")
    );
    expect((screen.getByLabelText("PIN code") as HTMLInputElement).value).toBe(
      "560001"
    );
    // Nothing was invented: the name is still the buyer's to type.
    expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("");
  });

  it("takes a buyer from a typed address through to a placed order", async () => {
    const user = userEvent.setup();
    await seed(2);
    render(createElement(CheckoutClient));

    await fillAddress(user);
    await user.click(screen.getByRole("button", { name: "Save and deliver here" }));

    // Saved for next time, and the summary step is now the one open.
    await waitFor(() => expect(addresses()).toHaveLength(1));
    const summary = within(screen.getByLabelText("Order summary"));
    expect(summary.getByText("Pipe")).toBeTruthy();
    expect(summary.getByText("2 × ₹118.00")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Continue to payment" }));

    // Cash on delivery, so the buyer's choice is recorded on the order.
    await user.click(screen.getByRole("radio", { name: /Cash on delivery/ }));
    await user.click(screen.getByRole("button", { name: /Place order/ }));

    await waitFor(() => expect(orders()).toHaveLength(1));
    const [order] = orders();
    expect(order.lines).toHaveLength(1);
    expect(order.totals.total).toBe(236);
    expect(order.payment.label).toBe("Cash on delivery");
    expect(order.address.name).toBe("Asha Rao");
    expect(order.id).toMatch(/^TP-\d{8}-/);

    // The cart has become the order, and the buyer lands on the confirmation.
    expect(cart()).toEqual({});
    expect(push).toHaveBeenCalledWith(
      `/marketplace/shop/orders/${encodeURIComponent(order.id)}`
    );
  });

  it("says plainly that no card is charged, before the button rather than after", async () => {
    const user = userEvent.setup();
    await seed();
    saveAddresses([SAVED]);
    render(createElement(CheckoutClient));

    // Nothing about payment is on screen until the buyer is on that step.
    expect(screen.queryByText(/No card is charged here/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Deliver to this address" }));
    await user.click(screen.getByRole("button", { name: "Continue to payment" }));

    expect(screen.getByText(/No card is charged here/)).toBeTruthy();
  });

  it("offers a saved address rather than the form again", async () => {
    const user = userEvent.setup();
    await seed();
    saveAddresses([SAVED]);
    render(createElement(CheckoutClient));

    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.queryByLabelText("Full name")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Deliver to this address" }));
    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeTruthy();

    // And the address it is going to is still on screen, collapsed.
    expect(screen.getByText(/Sunrise Apartments/)).toBeTruthy();
  });

  it("lets a saved address be removed", async () => {
    const user = userEvent.setup();
    await seed();
    saveAddresses([SAVED]);
    render(createElement(CheckoutClient));

    await user.click(
      screen.getByLabelText("Remove the address for Asha Rao")
    );

    await waitFor(() => expect(addresses()).toEqual([]));
    // With none left, the form is what the step shows.
    expect(screen.getByLabelText("Full name")).toBeTruthy();
  });

  it("has nothing to charge for when the cart is empty", async () => {
    await seedItems(records());
    render(createElement(CheckoutClient));

    expect(screen.getByText("There is nothing to pay for")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Place order/ })).toBeNull();
  });

  it("shows the same total the cart showed, on every step and on the button", async () => {
    const user = userEvent.setup();
    await seed(2);
    saveAddresses([SAVED]);
    render(createElement(CheckoutClient));

    const panel = within(screen.getByLabelText("Price details"));
    expect(panel.getByText("₹236.00")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Deliver to this address" }));
    await user.click(screen.getByRole("button", { name: "Continue to payment" }));

    expect(
      screen.getByRole("button", { name: "Place order · ₹236.00" })
    ).toBeTruthy();
  });
});

describe("order confirmation", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  /** An order as `placeOrder` would have written it. */
  function placed(): Order {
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
      totals: {
        items: 1,
        units: 2,
        taxable: 200,
        tax: 36,
        total: 236,
      },
      address: SAVED,
      payment: { method: "cod", label: "Cash on delivery" },
    };
  }

  function saveOrders(rows: Order[]) {
    window.localStorage.setItem(ORDERS_KEY, JSON.stringify(rows));
  }

  it("confirms the order, where it is going and when it should arrive", () => {
    saveOrders([placed()]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    expect(screen.getByRole("heading", { name: "Order placed" })).toBeTruthy();
    // Once in the breadcrumb, once under the tick.
    expect(screen.getAllByText("TP-20260904-A1B2")).toHaveLength(2);
    // Four days on, said with the weekday the way a delivery date is said.
    expect(screen.getByText(/Arriving by .*8 Sept/)).toBeTruthy();
    expect(screen.getByText("Cash on delivery")).toBeTruthy();
    expect(screen.getByText("Flat 4B, Sunrise Apartments")).toBeTruthy();
    // No "you saved" line: the seller's discount comes off the invoice they
    // raise, so an order cannot honestly total up a saving of its own.
    expect(screen.queryByText(/You saved/)).toBeNull();
  });

  it("reads the amounts off the order, not off the catalogue", () => {
    // The item is gone from the catalogue entirely; the order still adds up.
    saveOrders([placed()]);
    render(createElement(OrderClient, { orderId: "TP-20260904-A1B2" }));

    expect(screen.getByText("2 NOS × ₹118.00")).toBeTruthy();
    expect(screen.getAllByText("₹236.00").length).toBeGreaterThan(0);
  });

  it("says so, with a way out, when the number matches nothing here", () => {
    render(createElement(OrderClient, { orderId: "TP-19700101-ZZZZ" }));

    expect(screen.getByText("No order with that number here")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Your orders/ }).getAttribute("href")
    ).toBe("/marketplace/shop/orders");
  });

  it("lists the orders placed, newest first, each linking to its own page", () => {
    const older = { ...placed(), id: "TP-20260901-OLD1" };
    saveOrders([placed(), older]);
    render(createElement(OrdersClient));

    const links = screen.getAllByRole("link");
    const orderLinks = links.filter((link) =>
      link.getAttribute("href")?.includes("/orders/")
    );
    expect(orderLinks[0].getAttribute("href")).toBe(
      "/marketplace/shop/orders/TP-20260904-A1B2"
    );
    expect(screen.getByText("2 orders")).toBeTruthy();
  });

  it("points at the shop when no order has been placed", () => {
    render(createElement(OrdersClient));

    expect(screen.getByText("No orders yet")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Browse the shop/ }).getAttribute("href")
    ).toBe("/marketplace/shop");
  });
});
