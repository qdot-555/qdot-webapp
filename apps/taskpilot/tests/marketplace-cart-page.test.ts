// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { cartRecommendations } from "@/app/marketplace/shop/recommendations";
import CartClient from "@/app/marketplace/shop/cart/CartClient";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();

const CART_KEY = "taskpilot:marketplace:cart:v1";

interface SeedItem {
  item: string;
  total?: string;
  category?: string;
  type?: "product" | "service";
  primaryUnit?: string;
  discount?: string;
  discountMode?: "percentage" | "amount";
  showInOnlineStore?: boolean;
}

function records(items: SeedItem[]): GoodsServiceRecord[] {
  return items.map(({ item, total = "118.00", ...rest }, index) => {
    const paid = Number(total);
    return {
      id: `id-${index + 1}`,
      createdAt: "2026-01-01T00:00:00.000Z",
      item,
      type: "product",
      hsn: "7304",
      category: "Pipes",
      barcode: "",
      media: [],
      // Kept in step with the total, so a seeded price and its tax add up.
      taxableValue: (paid / 1.18).toFixed(2),
      tax: (paid - paid / 1.18).toFixed(2),
      invoiceValue: total,
      total,
      sellingPrice: "",
      taxRate: "18",
      // Promoted by default: these tests are about the cart, not about which
      // items the seller put in the shop.
      showInOnlineStore: true,
      ...rest,
    } as GoodsServiceRecord;
  });
}

/** A catalogue and a cart, the two things the page reads. */
function seed(items: SeedItem[], cart: Record<string, number>) {
  window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
  return seedItems(records(items));
}

function cart(): Record<string, number> {
  return JSON.parse(window.localStorage.getItem(CART_KEY) ?? "{}");
}

function prices() {
  return within(screen.getByLabelText("Price details"));
}

describe("cart page", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("lists what is in the cart with the price and the line total", async () => {
    await seed([{ item: "Pipe", total: "800.00", discount: "20" }], { "id-1": 2 });
    render(createElement(CartClient));

    expect(screen.getByRole("heading", { name: "Pipe" })).toBeTruthy();
    expect(screen.getByText("₹800.00")).toBeTruthy();
    // Two of them. The line, the price panel and the bar a phone gets all agree.
    expect(screen.getAllByText("₹1,600.00")).toHaveLength(3);
    expect(screen.getByText("1 item · 2 units")).toBeTruthy();
  });

  it("states the seller's discount without pricing anything off it", async () => {
    await seed([{ item: "Pipe", total: "800.00", discount: "20" }], { "id-1": 2 });
    render(createElement(CartClient));

    expect(screen.getByText("Discount on invoice: 20%")).toBeTruthy();
    // ₹800 is what the seller set, so ₹800 is what the line says. A "was
    // ₹1,000" here would be a price nobody entered, and "20% off" would claim
    // the discount is already in the ₹1,600 below, which it is not.
    expect(screen.queryByText("₹1,000.00")).toBeNull();
    expect(screen.queryByText(/% off/)).toBeNull();
  });

  it("breaks the total down without claiming a saving", async () => {
    await seed([{ item: "Pipe", total: "800.00", discount: "20" }], { "id-1": 1 });
    render(createElement(CartClient));

    const panel = prices();
    expect(panel.getByText("Price (1 item)")).toBeTruthy();
    expect(panel.getByText("Free")).toBeTruthy();
    expect(panel.getByText("₹800.00")).toBeTruthy();
    // The seller's discount is not in these figures, so the panel does not add
    // it up as money the buyer is keeping.
    expect(screen.queryByText(/You will save/)).toBeNull();
  });

  it("says nothing about a discount when the seller set none", async () => {
    await seed([{ item: "Pipe" }], { "id-1": 1 });
    render(createElement(CartClient));

    expect(screen.queryByText(/Discount on invoice/)).toBeNull();
    expect(screen.queryByText(/You will save/)).toBeNull();
  });

  it("leads to the checkout, from the panel and from the bar on a phone", async () => {
    await seed([{ item: "Pipe" }], { "id-1": 1 });
    render(createElement(CartClient));

    const links = screen.getAllByRole("link", { name: "Proceed to pay" });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.getAttribute("href")).toBe("/marketplace/shop/checkout");
    }
  });

  it("changes a quantity and removes a line", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Pipe" }, { item: "Valve" }], { "id-1": 1, "id-2": 1 });
    render(createElement(CartClient));

    await user.click(screen.getByLabelText("Increase quantity of Pipe"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 2, "id-2": 1 }));

    await user.click(screen.getByLabelText("Remove Valve from cart"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 2 }));
  });

  it("offers a cleared cart back instead of asking first", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Pipe" }], { "id-1": 3 });
    render(createElement(CartClient));

    await user.click(screen.getByRole("button", { name: "Clear cart" }));
    await waitFor(() => expect(cart()).toEqual({}));
    expect(screen.getByText("Your cart is empty")).toBeTruthy();
  });

  it("points back at the shop when there is nothing in the cart", async () => {
    await seed([{ item: "Pipe" }], {});
    render(createElement(CartClient));

    expect(screen.getByText("Your cart is empty")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Browse the shop/ }).getAttribute("href")
    ).toBe("/marketplace/shop");
    // Nothing to pay for, so nothing offers to.
    expect(screen.queryByRole("link", { name: "Proceed to pay" })).toBeNull();
  });

  it("suggests other items, never the ones already in the cart", async () => {
    await seed(
      [
        { item: "Pipe" },
        { item: "Valve", category: "Valves" },
        { item: "Elbow", total: "120.00" },
      ],
      { "id-1": 1 }
    );
    render(createElement(CartClient));

    const strip = within(
      screen.getByRole("region", { name: "Buyers also add these" })
    );
    expect(strip.getByRole("heading", { name: "Elbow" })).toBeTruthy();
    expect(strip.queryByRole("heading", { name: "Pipe" })).toBeNull();
  });

  it("drops a line whose item the seller has since deleted", async () => {
    await seed([{ item: "Pipe" }], { "id-1": 1, "gone": 4 });
    render(createElement(CartClient));

    expect(screen.getByText("1 item · 1 unit")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------

/** Bare records, for the ordering logic on its own. */
function pool(items: SeedItem[]) {
  return records(items);
}

function names(list: GoodsServiceRecord[]) {
  return list.map((r) => r.item);
}

describe("cartRecommendations", () => {
  it("suggests nothing when the cart is empty", () => {
    expect(cartRecommendations(pool([{ item: "Pipe" }]), [])).toEqual([]);
  });

  it("leaves out everything already in the cart", () => {
    const all = pool([{ item: "Pipe" }, { item: "Valve" }]);
    expect(names(cartRecommendations(all, [all[0]]))).toEqual(["Valve"]);
  });

  it("puts the same category first, however many cart lines share it", () => {
    const all = pool([
      { item: "Pipe", category: "Pipes" },
      { item: "Consulting", category: "Services", type: "service" },
      { item: "Elbow", category: "Pipes" },
    ]);
    expect(names(cartRecommendations(all, [all[0]]))).toEqual([
      "Elbow",
      "Consulting",
    ]);
  });

  it("prefers a price near what the buyer has been spending", () => {
    const all = pool([
      { item: "In cart", total: "1000.00" },
      { item: "Far", total: "50.00" },
      { item: "Near", total: "950.00" },
    ]);
    expect(names(cartRecommendations(all, [all[0]]))).toEqual(["Near", "Far"]);
  });

  it("keeps out what the seller unlisted", () => {
    const all = pool([
      { item: "Pipe" },
      { item: "Draft", showInOnlineStore: false },
    ]);
    expect(names(cartRecommendations(all, [all[0]]))).toEqual([]);
  });

  it("stops at the limit it is given", () => {
    const all = pool([
      { item: "Pipe" },
      { item: "A" },
      { item: "B" },
      { item: "C" },
    ]);
    expect(cartRecommendations(all, [all[0]], 2)).toHaveLength(2);
    expect(cartRecommendations(all, [all[0]], 0)).toEqual([]);
  });
});
