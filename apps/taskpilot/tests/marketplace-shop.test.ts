// @vitest-environment jsdom
import { createElement, Fragment } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/marketplace/shop",
}));

import { toast } from "sonner";
import ShopClient from "@/app/marketplace/shop/ShopClient";
import ShopTopBar from "@/app/marketplace/shop/ShopTopBar";
import QuantityStepper from "@/app/marketplace/shop/QuantityStepper";
import { resetShopFilters } from "@/app/marketplace/shop/filters-store";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

installCatalogueServer();

const CART_KEY = "taskpilot:marketplace:cart:v1";

interface SeedItem {
  item: string;
  total?: string;
  showInOnlineStore?: boolean;
  notForSale?: boolean;
  primaryUnit?: string;
  category?: string;
  type?: "product" | "service";
  /** Set to strip the amounts, leaving an item the seller never priced. */
  unpriced?: boolean;
}

/** Put a catalogue in the store the shop reads from. */
function seed(items: SeedItem[]) {
  const records = items.map(({ item, total = "118.00", unpriced, ...rest }, i) => ({
    id: `id-${i + 1}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    item,
    type: "product",
    hsn: "7304",
    category: "Pipes",
    barcode: "",
    media: [],
    taxableValue: unpriced ? "" : "100.00",
    tax: unpriced ? "" : "18.00",
    invoiceValue: unpriced ? "" : total,
    total: unpriced ? "" : total,
    sellingPrice: "",
    // Promoted by default, so a test that is about the shop does not have to
    // say so on every item. The seller's side defaults the other way.
    showInOnlineStore: true,
    ...rest,
  }));
  return seedItems(records as unknown as GoodsServiceRecord[]);
}

/**
 * The shop as a buyer meets it: the bar the layout puts above every page, and the
 * page under it. They are rendered together because the search box lives in the
 * bar and the grid it narrows lives in the page — testing either alone would test
 * half of a control.
 */
function shop() {
  return createElement(Fragment, null, createElement(ShopTopBar), createElement(ShopClient));
}

/** The cart panel, so a rupee figure is not confused with a card's price. */
function cartPanel() {
  return within(screen.getByLabelText("Cart"));
}

function cart(): Record<string, number> {
  return JSON.parse(window.localStorage.getItem(CART_KEY) ?? "{}");
}

describe("marketplace shop", () => {
  beforeEach(() => {
    window.localStorage.clear();
    // The filters are shared by the bar and the page, so they outlive a render.
    resetShopFilters();
  });

  it("gives an unstocked shop the width, without a rail or a cart beside it", () => {
    render(createElement(ShopClient));

    expect(screen.getByText("Nothing is listed for buyers yet")).toBeTruthy();
    // The help line is one sentence: it should read as one, not wrap a few words
    // to a line down a column meant for the filters.
    expect(
      screen.getByText(/press “Promote to shop”/).className
    ).not.toMatch(/max-w-sm/);
    expect(
      screen.getByRole("link", { name: /Open Products & Services/ })
        .getAttribute("href")
    ).toBe("/catalogue/products-and-services");

    // With nothing listed there is nothing to filter and nothing that could be
    // in the cart, so neither has anything to say.
    expect(screen.queryByLabelText("Cart")).toBeNull();
    expect(screen.queryByLabelText("Sort items")).toBeNull();
  });

  it("shows each listed item with its unit price", async () => {
    await seed([{ item: "Desktop", primaryUnit: "PCS" }]);
    render(createElement(ShopClient));

    expect(screen.getByText("Desktop")).toBeTruthy();
    // The price is set the way a shop sets one — small ₹, large rupees, small
    // paise — so the amount is labelled to be read out as the one price it is.
    expect(screen.getByLabelText("₹118.00")).toBeTruthy();
    expect(screen.getByText("per PCS")).toBeTruthy();
  });

  it("keeps out what the seller unlisted or marked not for sale", async () => {
    await seed([
      { item: "Desktop" },
      { item: "Draft item", showInOnlineStore: false },
      { item: "Display only", notForSale: true },
    ]);
    render(createElement(ShopClient));

    expect(screen.getByText("Desktop")).toBeTruthy();
    expect(screen.queryByText("Draft item")).toBeNull();
    expect(screen.queryByText("Display only")).toBeNull();
    // The count above the results is the only place the total is said.
    expect(screen.getByText("1–1 of 1 results")).toBeTruthy();
  });

  /** Nine items over two categories: enough to earn a shop-front. */
  const bigShop = () =>
    seed([
      ...Array.from({ length: 5 }, (_, i) => ({
        item: `Pipe ${i + 1}`,
        category: "Pipes",
        total: `${(i + 1) * 100}.00`,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        item: `Valve ${i + 1}`,
        category: "Valves",
        total: `${600 + i * 100}.00`,
      })),
    ]);

  it("opens a small shop straight on the products, with no banners in the way", async () => {
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ShopClient));

    // Two items are their own shop-front; a banner would show them twice.
    expect(screen.queryByLabelText("Deals and categories")).toBeNull();
  });

  it("puts a shop-front above the grid once there is enough to browse", async () => {
    await bigShop();
    render(createElement(ShopClient));

    const front = within(screen.getByLabelText("Deals and categories"));
    // Both worked out from the catalogue: cheapest pipe ₹100, cheapest valve ₹600.
    expect(front.getByText("Under ₹199")).toBeTruthy();
    expect(front.getByText("Under ₹799")).toBeTruthy();
    expect(front.getByText("Pipes")).toBeTruthy();
    expect(front.getByText("Lowest prices in the shop")).toBeTruthy();
    expect(front.getByLabelText("More deals")).toBeTruthy();
  });

  it("gets the shop-front out of the way as soon as a buyer searches", async () => {
    const user = userEvent.setup();
    await bigShop();
    render(shop());

    await user.type(screen.getByLabelText("Search items"), "Valve 3");

    await waitFor(() =>
      expect(screen.queryByLabelText("Deals and categories")).toBeNull()
    );
    expect(screen.getByText("Results for “Valve 3”")).toBeTruthy();
  });

  it("adds one, then counts up from the stepper the button turns into", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }]);
    render(createElement(ShopClient));

    // A quantity beside every price is noise before anything is chosen, so the
    // card offers one control until the item is in the cart.
    expect(screen.queryByLabelText("Increase quantity of Desktop")).toBeNull();

    await user.click(screen.getByLabelText("Add Desktop to cart"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 1 }));

    const [cardPlus] = await screen.findAllByLabelText(
      "Increase quantity of Desktop"
    );
    await user.click(cardPlus);

    await waitFor(() => expect(cart()).toEqual({ "id-1": 2 }));
    // Two units at ₹118.00, so the panel adds up rather than echoing the price.
    const panel = cartPanel();
    expect(panel.getByText("2 × ₹118.00")).toBeTruthy();
    expect(panel.getByText("₹200.00")).toBeTruthy();
    expect(panel.getByText("₹36.00")).toBeTruthy();
    // The line amount and the total are both ₹236.00 on a one-item cart.
    expect(panel.getAllByText("₹236.00")).toHaveLength(2);
  });

  it("removes a line and clears the cart", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ShopClient));

    await user.click(screen.getByLabelText("Add Desktop to cart"));
    await user.click(screen.getByLabelText("Add Ear phone to cart"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 1, "id-2": 1 }));

    const [removeDesktop] = screen.getAllByLabelText("Remove Desktop from cart");
    await user.click(removeDesktop);
    await waitFor(() => expect(cart()).toEqual({ "id-2": 1 }));

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(cart()).toEqual({}));
    expect(
      screen.getByText(/Nothing in the cart yet/)
    ).toBeTruthy();
  });

  it("offers a cleared cart back instead of asking first", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ShopClient));

    await user.click(screen.getByLabelText("Add Desktop to cart"));
    await user.click(screen.getByLabelText("Add Ear phone to cart"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 1, "id-2": 1 }));

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(cart()).toEqual({}));

    // Clearing throws away every quantity the buyer set, one tap from the cart,
    // so the way out has to come with it.
    const [, options] = vi.mocked(toast.success).mock.calls.at(-1) ?? [];
    const action = (options as { action?: { label: string; onClick: () => void } })
      ?.action;
    expect(action?.label).toBe("Undo");

    action?.onClick();
    await waitFor(() => expect(cart()).toEqual({ "id-1": 1, "id-2": 1 }));
  });

  it("points at the catalogue when nothing is listed", () => {
    render(createElement(ShopClient));

    const link = screen.getByRole("link", { name: /Open Products & Services/ });
    expect(link.getAttribute("href")).toBe("/catalogue/products-and-services");
  });

  it("searches by name", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(shop());

    await user.type(screen.getByLabelText("Search items"), "ear");

    await waitFor(() => expect(screen.queryByText("Desktop")).toBeNull());
    expect(screen.getByText("Ear phone")).toBeTruthy();
    // The count a shop puts above its results: how many are shown, out of how
    // many are listed.
    expect(screen.getByText("1–1 of 2 results")).toBeTruthy();
  });

  it("offers no add button on an item the seller never priced", async () => {
    await seed([{ item: "Custom job", unpriced: true }]);
    render(createElement(ShopClient));

    expect(screen.getByText("Price on request")).toBeTruthy();
    expect(screen.getByText("Ask the seller for a price")).toBeTruthy();
    expect(screen.queryByLabelText("Add Custom job to cart")).toBeNull();
  });

  it("filters products and services once both are on offer", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }, { item: "Installation", type: "service" }]);
    render(createElement(ShopClient));

    // Ticked in the rail, and it says how many it would leave.
    await user.click(screen.getByRole("checkbox", { name: "Services (1)" }));

    await waitFor(() => expect(screen.queryByText("Desktop")).toBeNull());
    expect(screen.getByText("Installation")).toBeTruthy();
  });

  it("leaves the type filter out when everything is the same kind", async () => {
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ShopClient));

    // A choice between products and services with no services to choose could
    // only ever empty the grid, so the rail does not offer it.
    expect(screen.queryByRole("checkbox", { name: /Services/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /Products/ })).toBeNull();
  });

  it("puts the running total within reach on a small screen", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }]);
    render(createElement(ShopClient));

    // The bar is what a phone gets in place of the panel beside the grid, so it
    // only appears once there is something in the cart.
    expect(screen.queryByRole("link", { name: /Go to cart/ })).toBeNull();

    await user.click(screen.getByLabelText("Add Desktop to cart"));

    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: /Go to cart/ }).length)
        .toBeGreaterThan(0)
    );
    expect(screen.getByText("1 unit in cart")).toBeTruthy();
    // Every one of them goes to the cart's own page rather than a drawer.
    for (const link of screen.getAllByRole("link", { name: /Go to cart/ })) {
      expect(link.getAttribute("href")).toBe("/marketplace/shop/cart");
    }
  });

  it("opens the item's own page from the card, at a shareable address", async () => {
    await seed([{ item: "Desktop" }]);
    render(createElement(ShopClient));

    // Both the picture and the name go there, the way a listing behaves anywhere
    // else. The id in the path is what makes the address worth sending on.
    for (const name of ["Desktop", "View Desktop"]) {
      expect(
        screen.getByRole("link", { name }).getAttribute("href")
      ).toBe("/marketplace/shop/id-1");
    }
  });

  // The way across to the catalogue lives on the bar above the page rather than
  // on the page, so it is covered in the top bar's own test.
});

describe("quantity stepper", () => {
  it("counts up one at a time", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      createElement(QuantityStepper, { value: 2, onChange, itemName: "Desktop" })
    );

    await user.click(screen.getByLabelText("Increase quantity of Desktop"));
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it("stops at a ceiling, so a held button cannot run the quantity away", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      createElement(QuantityStepper, { value: 999, onChange, itemName: "Desktop" })
    );

    const plus = screen.getByLabelText("Increase quantity of Desktop");
    expect(plus.hasAttribute("disabled")).toBe(true);
    await user.click(plus);
    expect(onChange).not.toHaveBeenCalled();
  });
});
