// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import type {
  GoodsServiceRecord,
  MediaItem,
} from "@/lib/validations/goods-service";
import {
  itemIdFromParam,
  productHref,
  recommendedItems,
} from "@/app/marketplace/shop/recommendations";
import {
  descriptionParagraphs,
  plainText,
} from "@/app/marketplace/shop/item-text";
import ProductClient from "@/app/marketplace/shop/[id]/ProductClient";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();

const CART_KEY = "taskpilot:marketplace:cart:v1";

interface SeedItem {
  id?: string;
  item: string;
  total?: string;
  category?: string;
  type?: "product" | "service";
  showInOnlineStore?: boolean;
  notForSale?: boolean;
  primaryUnit?: string;
  description?: string;
  barcode?: string;
  media?: MediaItem[];
  discount?: string;
  discountMode?: "percentage" | "amount";
  /** Set to strip the amounts, leaving an item the seller never priced. */
  unpriced?: boolean;
}

function record(
  { item, total = "118.00", unpriced, ...rest }: SeedItem,
  index = 0
): GoodsServiceRecord {
  return {
    id: `id-${index + 1}`,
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
    taxRate: "18",
    // Promoted by default, so only the tests that are about promotion say
    // otherwise. New items in the catalogue default the other way.
    showInOnlineStore: true,
    ...rest,
  } as GoodsServiceRecord;
}

function records(items: SeedItem[]) {
  return items.map((item, index) => record(item, index));
}

/** Put a catalogue in the store the product page reads from. */
function seed(items: SeedItem[]) {
  return seedItems(records(items));
}

/** Two pictures for one item, named so a thumbnail can be picked out by label. */
function pics(prefix: string): MediaItem[] {
  return [1, 2].map((n) => ({
    id: `${prefix}-${n}`,
    kind: "image" as const,
    name: `${prefix}-${n}`,
    dataUrl: `data:image/png;base64,${prefix}${n}`,
  }));
}

function cart(): Record<string, number> {
  return JSON.parse(window.localStorage.getItem(CART_KEY) ?? "{}");
}

function names(list: GoodsServiceRecord[]) {
  return list.map((r) => r.item);
}

describe("productHref", () => {
  it("puts the id in the path", () => {
    expect(productHref("id-1")).toBe("/marketplace/shop/id-1");
  });

  it("escapes an id that would otherwise break the path", () => {
    expect(productHref("a/b?c")).toBe("/marketplace/shop/a%2Fb%3Fc");
  });
});

describe("itemIdFromParam", () => {
  it("reads an escaped id back out of the address", () => {
    expect(itemIdFromParam("a%2Fb%3Fc")).toBe("a/b?c");
  });

  it("round-trips whatever productHref wrote", () => {
    const id = "a/b?c #1";
    const segment = productHref(id).slice("/marketplace/shop/".length);
    expect(itemIdFromParam(segment)).toBe(id);
  });

  it("takes a mangled address as it stands instead of throwing", () => {
    // A shared link is the one address a stranger can break — truncated by a chat
    // app, or pasted with a stray "%". These used to end the page in a URIError
    // instead of the "this item is not here" message.
    expect(itemIdFromParam("50%")).toBe("50%");
    expect(itemIdFromParam("%E0%A4")).toBe("%E0%A4");
    expect(itemIdFromParam("%")).toBe("%");
  });
});

describe("plainText", () => {
  it("reads the words out of stored markup", () => {
    expect(plainText("<p>Steel <b>pipe</b></p>")).toBe("Steel pipe");
  });

  it("decodes the entities the editor writes", () => {
    expect(plainText("<p>Nuts&nbsp;&amp;&nbsp;bolts</p>")).toBe("Nuts & bolts");
  });

  it("is empty for nothing at all", () => {
    expect(plainText(undefined)).toBe("");
    expect(plainText("<p></p>")).toBe("");
  });

  it("leaves an escaped tag as the text the seller typed", () => {
    // "&amp;lt;" is the four characters "&lt;", not a tag. Decoding the ampersand
    // first turned the seller's words into markup they never wrote.
    expect(plainText("<p>Use &amp;lt;br&amp;gt; to break a line</p>")).toBe(
      "Use &lt;br&gt; to break a line"
    );
  });
});

describe("descriptionParagraphs", () => {
  it("keeps the writer's paragraph breaks", () => {
    expect(descriptionParagraphs("<p>One</p><p>Two</p>")).toEqual(["One", "Two"]);
  });

  it("breaks on a line break too", () => {
    expect(descriptionParagraphs("First<br>Second")).toEqual(["First", "Second"]);
  });

  it("drops the empty ones a rich-text editor leaves behind", () => {
    expect(descriptionParagraphs("<p>One</p><p></p><p>Two</p>")).toEqual([
      "One",
      "Two",
    ]);
  });

  it("reads plain text as one paragraph", () => {
    expect(descriptionParagraphs("Just words")).toEqual(["Just words"]);
  });
});

describe("recommendedItems", () => {
  it("never suggests the item being looked at", () => {
    const all = records([{ item: "Desktop" }, { item: "Ear phone" }]);
    expect(names(recommendedItems(all, all[0]))).toEqual(["Ear phone"]);
  });

  it("puts the same category and kind first", () => {
    const all = records([
      { item: "Viewed", category: "Pipes" },
      { item: "Other category", category: "Cables" },
      { item: "Same category", category: "Pipes" },
      { item: "Same category service", category: "Pipes", type: "service" },
    ]);

    expect(names(recommendedItems(all, all[0]))).toEqual([
      "Same category",
      "Same category service",
      "Other category",
    ]);
  });

  it("treats a blank category as nothing in common", () => {
    const all = records([
      { item: "Viewed", category: "" },
      { item: "Also blank", category: "" },
      { item: "A service", category: "", type: "service" },
    ]);

    // Both are the same kind as the viewed item, so the tie breaks on name.
    expect(names(recommendedItems(all, all[0]))).toEqual([
      "Also blank",
      "A service",
    ]);
  });

  it("prefers the nearer price inside a group", () => {
    const all = records([
      { item: "Viewed", total: "100.00" },
      { item: "Far", total: "900.00" },
      { item: "Near", total: "110.00" },
    ]);

    expect(names(recommendedItems(all, all[0]))).toEqual(["Near", "Far"]);
  });

  it("puts an unpriced item last within its group", () => {
    const all = records([
      { item: "Viewed", total: "100.00" },
      { item: "No price", unpriced: true },
      { item: "Priced", total: "150.00" },
    ]);

    expect(names(recommendedItems(all, all[0]))).toEqual(["Priced", "No price"]);
  });

  it("leaves out what a buyer is not allowed to see", () => {
    const all = records([
      { item: "Viewed" },
      { item: "Hidden", showInOnlineStore: false },
      { item: "Not for sale", notForSale: true },
      { item: "On sale" },
    ]);

    expect(names(recommendedItems(all, all[0]))).toEqual(["On sale"]);
  });

  it("stops at the limit", () => {
    const all = records(
      Array.from({ length: 12 }, (_, i) => ({ item: `Item ${i}` }))
    );

    expect(recommendedItems(all, all[0])).toHaveLength(8);
    expect(recommendedItems(all, all[0], 3)).toHaveLength(3);
    expect(recommendedItems(all, all[0], 0)).toEqual([]);
  });

  it("suggests nothing when there is nothing else", () => {
    const all = records([{ item: "Only one" }]);
    expect(recommendedItems(all, all[0])).toEqual([]);
  });
});

describe("product page", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows the item named by the id in the address", async () => {
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ProductClient, { id: "id-2" }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Ear phone" })
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "Desktop" })).toBeNull();
  });

  it("breaks down what a unit costs", async () => {
    await seed([{ item: "Desktop", primaryUnit: "PCS" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    // The headline price and the invoice value are the same figure.
    expect(screen.getAllByText("₹118.00")).toHaveLength(2);
    // The unit is spelled out rather than left as the code on the record.
    expect(screen.getByText("per PIECES")).toBeTruthy();
    expect(screen.getByText("Taxable value")).toBeTruthy();
    expect(screen.getByText("₹100.00")).toBeTruthy();
    expect(screen.getByText("Tax (18%)")).toBeTruthy();
    expect(screen.getByText("₹18.00")).toBeTruthy();
  });

  it("keeps a discount out of the figures that add up", async () => {
    await seed([{ item: "Desktop", discount: "10", discountMode: "percentage" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    // Nothing takes the discount off the cart, so it belongs with the item's
    // details and not inside a breakdown a buyer reads as arithmetic.
    expect(screen.getByText("Discount on invoice")).toBeTruthy();
    expect(screen.getByText("10%")).toBeTruthy();
    expect(screen.queryByText("Discount")).toBeNull();
    // The breakdown still adds up on its own: 100 + 18 = 118.
    expect(screen.getByText("Taxable value")).toBeTruthy();
    expect(screen.getAllByText("₹118.00")).toHaveLength(2);
  });

  it("lists the seller's codes and the description", async () => {
    await seed([
      {
        item: "Desktop",
        barcode: "8901234",
        description: "<p>Fast machine.</p><p>Two year warranty.</p>",
      },
    ]);
    render(createElement(ProductClient, { id: "id-1" }));

    expect(screen.getByText("Fast machine.")).toBeTruthy();
    expect(screen.getByText("Two year warranty.")).toBeTruthy();
    expect(screen.getByText("HSN / SAC")).toBeTruthy();
    expect(screen.getByText("8901234")).toBeTruthy();
  });

  it("adds to the cart, then counts up from the stepper", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    await user.click(screen.getByLabelText("Add Desktop to cart"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 1 }));

    await user.click(await screen.findByLabelText("Increase quantity of Desktop"));
    await waitFor(() => expect(cart()).toEqual({ "id-1": 2 }));

    // The line total is spelled out so the quantity is not just a number.
    expect(screen.getByText(/2 × ₹118.00 =/)).toBeTruthy();
    expect(screen.getByText("₹236.00")).toBeTruthy();
    expect(screen.getByText("2 in cart")).toBeTruthy();
  });

  it("offers no add button on an item the seller never priced", async () => {
    await seed([{ item: "Custom job", unpriced: true }]);
    render(createElement(ProductClient, { id: "id-1" }));

    expect(screen.queryByLabelText("Add Custom job to cart")).toBeNull();
    expect(screen.getByText(/has not put a price on this one/)).toBeTruthy();
  });

  it("suggests other items below, and links each to its own page", async () => {
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    const strip = within(
      screen.getByRole("region", { name: "You might also like" })
    );
    expect(
      strip.getByRole("link", { name: "Ear phone" }).getAttribute("href")
    ).toBe("/marketplace/shop/id-2");
    // Never itself.
    expect(strip.queryByRole("link", { name: "Desktop" })).toBeNull();
  });

  it("leaves the strip out when there is nothing else to suggest", async () => {
    await seed([{ item: "Desktop" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    expect(screen.queryByText("You might also like")).toBeNull();
  });

  it("adds a suggested item to the cart without leaving the page", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    await user.click(screen.getByLabelText("Add Ear phone to cart"));
    await waitFor(() => expect(cart()).toEqual({ "id-2": 1 }));
  });

  it("says so, kindly, when the id names nothing", async () => {
    await seed([{ item: "Desktop" }]);
    render(createElement(ProductClient, { id: "id-does-not-exist" }));

    expect(screen.getByText("This item is not here")).toBeTruthy();
    // The catalogue is browser-local, which is the likeliest reason a shared link
    // finds nothing, so the page says that rather than leaving them guessing.
    expect(screen.getByText(/kept in the browser it was entered in/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Back to the shop/ }).getAttribute("href")
    ).toBe("/marketplace/shop");
  });

  it("will not sell an item the seller took out of the shop", async () => {
    await seed([{ item: "Draft item", showInOnlineStore: false }]);
    render(createElement(ProductClient, { id: "id-1" }));

    expect(screen.getByText("Draft item is not on sale")).toBeTruthy();
    expect(screen.queryByLabelText("Add Draft item to cart")).toBeNull();
  });

  it("gives a way back to the shop and the marketplace", async () => {
    await seed([{ item: "Desktop" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    const crumbs = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByRole("link", { name: "Marketplace" }).getAttribute("href")).toBe(
      "/marketplace"
    );
    expect(crumbs.getByRole("link", { name: "Shop" }).getAttribute("href")).toBe(
      "/marketplace/shop"
    );
  });

  it("starts a followed suggestion on its own first picture", async () => {
    const user = userEvent.setup();
    await seed([
      { item: "Desktop", media: pics("desk") },
      { item: "Ear phone", media: pics("ear") },
    ]);
    const view = render(createElement(ProductClient, { id: "id-1" }));

    await user.click(screen.getByLabelText("Show desk-2"));
    expect(screen.getByLabelText("Show desk-2").getAttribute("aria-current")).toBe(
      "true"
    );

    // Following a suggestion re-renders this page with another item. The gallery
    // used to keep the slot it was on, so the new item opened on its second
    // picture — or on whichever one happened to exist at that index.
    view.rerender(createElement(ProductClient, { id: "id-2" }));

    expect(screen.getByLabelText("Show ear-1").getAttribute("aria-current")).toBe(
      "true"
    );
  });

  it("copies the address of the page it is on", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    await seed([{ item: "Desktop" }]);
    render(createElement(ProductClient, { id: "id-1" }));

    await user.click(screen.getByRole("button", { name: /Copy link/ }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(window.location.href)
    );
  });
});
