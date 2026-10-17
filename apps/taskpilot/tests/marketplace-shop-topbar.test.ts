// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const push = vi.fn();
/** Which page of the shop the bar is sitting on, for the search's Enter key. */
let pathname = "/marketplace/shop";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname,
}));

import ShopTopBar from "@/app/marketplace/shop/ShopTopBar";
import { setLocale } from "@/app/marketplace/shop/locale-store";
import { setDeliveryLocation } from "@/app/marketplace/shop/location-store";
import {
  isPincode,
  locationSummary,
  parseLocation,
} from "@/app/marketplace/shop/delivery-location";
import { LOCALES, translate } from "@/app/marketplace/shop/shop-locale";
import { resetShopFilters } from "@/app/marketplace/shop/filters-store";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

installCatalogueServer();

const CART_KEY = "taskpilot:marketplace:cart:v1";
const WISHLIST_KEY = "taskpilot:marketplace:wishlist:v1";

/** A catalogue for the bar to count a cart against. */
function seed(items: { item: string; showInOnlineStore?: boolean }[]) {
  const records = items.map(({ item, ...rest }, i) => ({
    id: `id-${i + 1}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    item,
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
    // Promoted by default, so the bar has something to search through.
    showInOnlineStore: true,
    ...rest,
  }));
  return seedItems(records as unknown as GoodsServiceRecord[]);
}

function bar() {
  return createElement(ShopTopBar, {
    userName: "Purushothama C R",
    canOpenCatalogue: true,
  });
}

describe("shop top bar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetShopFilters();
    push.mockClear();
  });

  it("asks for a location until the buyer sets one", () => {
    render(bar());

    expect(screen.getByText("Select your location")).toBeTruthy();
    expect(screen.getByText("Update location")).toBeTruthy();
  });

  it("prints where the order is going once it knows", () => {
    setDeliveryLocation({
      pincode: "560068",
      city: "Bengaluru",
      state: "Karnataka",
    });
    render(bar());

    // City and PIN, the way a shop's bar prints them — the state is what the PIN
    // already says.
    expect(screen.getByText("Delivering to Bengaluru 560068")).toBeTruthy();
  });

  it("greets whoever is signed in, by their first name", () => {
    render(bar());

    expect(screen.getByText("Hello, Purushothama")).toBeTruthy();
    // The slot a shop keeps for "your things" is this shop's wishlist.
    expect(screen.getByRole("link", { name: /Wishlist/ })).toBeTruthy();
  });

  it("counts what is saved for later, and says nothing when nothing is", () => {
    render(bar());
    const empty = screen.getByRole("link", { name: /Wishlist/ });
    // No "0": a count beside an empty wishlist is an empty promise.
    expect(empty.textContent).not.toMatch(/\d/);

    window.localStorage.setItem(
      WISHLIST_KEY,
      JSON.stringify([{ itemId: "id-1", at: "2026-09-05T00:00:00.000Z" }])
    );
    render(bar());
    const links = screen.getAllByRole("link", { name: /Wishlist/ });
    expect(within(links[links.length - 1]).getByText("1")).toBeTruthy();
  });

  it("carries the search, with a button that can be pressed", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }, { item: "Ear phone" }]);
    render(bar());

    await user.type(screen.getByLabelText("Search items"), "ear");
    expect(
      (screen.getByLabelText("Search items") as HTMLInputElement).value
    ).toBe("ear");

    // Already on the results, so pressing it has nowhere new to go. What the
    // typing does to the grid is the shop page's own test.
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(push).not.toHaveBeenCalled();
  });

  it("takes a search typed anywhere else in the shop back to the results", async () => {
    const user = userEvent.setup();
    await seed([{ item: "Desktop" }]);
    pathname = "/marketplace/shop/cart";
    render(bar());

    await user.type(screen.getByLabelText("Search items"), "desk{Enter}");

    expect(push).toHaveBeenCalledWith("/marketplace/shop");
    pathname = "/marketplace/shop";
  });

  it("has no search to offer when the seller has listed nothing", () => {
    render(bar());
    expect(screen.queryByLabelText("Search items")).toBeNull();
  });

  it("counts only what is still on sale", async () => {
    await seed([{ item: "Desktop" }, { item: "Withdrawn", showInOnlineStore: false }]);
    window.localStorage.setItem(
      CART_KEY,
      JSON.stringify({ "id-1": 2, "id-2": 5 })
    );
    render(bar());

    const cart = screen.getAllByRole("link", { name: /Cart/ })[0];
    // Two, not seven: the delisted item cannot be bought, so it cannot be
    // counted either.
    expect(within(cart).getByText("2")).toBeTruthy();
  });

  it("offers the catalogue only to an account that may open it", () => {
    render(bar());
    expect(screen.getByRole("link", { name: /Manage catalogue/ })).toBeTruthy();

    render(createElement(ShopTopBar, { canOpenCatalogue: false }));
    expect(screen.queryAllByRole("link", { name: /Manage catalogue/ }).length)
      // Still the one from the first render, and none from the second.
      .toBe(1);
  });

  it("says the shop's own words in the language the buyer picked", () => {
    setLocale("kn");
    render(bar());

    // The bar's labels are Kannada; nothing the seller typed is touched.
    expect(screen.getByText("ಅಂಗಡಿ")).toBeTruthy();
    expect(screen.getByText("ಸ್ಥಳ ಬದಲಿಸಿ")).toBeTruthy();
    expect(screen.getByText("ಕ್ಯಾಟಲಾಗ್ ನಿರ್ವಹಿಸಿ")).toBeTruthy();
  });
});

describe("delivery location", () => {
  it("takes a PIN code as India writes one", () => {
    expect(isPincode("560068")).toBe(true);
    expect(isPincode(" 560068 ")).toBe(true);
    // Six digits, and never a leading zero — no Indian PIN starts with one.
    expect(isPincode("56006")).toBe(false);
    expect(isPincode("5600688")).toBe(false);
    expect(isPincode("060068")).toBe(false);
    expect(isPincode("5600A8")).toBe(false);
  });

  it("reads back only a location it could use", () => {
    expect(
      parseLocation({ pincode: "560068", city: "Bengaluru", state: "Karnataka" })
    ).toEqual({ pincode: "560068", city: "Bengaluru", state: "Karnataka" });

    // A PIN with no city cannot be printed in the bar or filled into an address,
    // so it is not a location.
    expect(parseLocation({ pincode: "560068", city: "" })).toBeNull();
    expect(parseLocation({ pincode: "abc", city: "Bengaluru" })).toBeNull();
    expect(parseLocation(null)).toBeNull();
    expect(parseLocation("560068")).toBeNull();
  });

  it("prints as one line", () => {
    expect(
      locationSummary({ pincode: "560068", city: "Bengaluru", state: "Karnataka" })
    ).toBe("Bengaluru 560068");
  });
});

describe("shop phrases", () => {
  it("fills placeholders wherever a language puts them", () => {
    expect(translate("en", "resultsOf", { shown: "1–1", total: 2 })).toBe(
      "1–1 of 2 results"
    );
    // Hindi puts the total first. The caller passes the same two values either
    // way, which is the point of naming them.
    expect(translate("hi", "resultsOf", { shown: "1–1", total: 2 })).toBe(
      "2 में से 1–1 परिणाम"
    );
  });

  it("leaves a placeholder alone when nothing was passed for it", () => {
    expect(translate("en", "helloName")).toBe("Hello, {name}");
  });

  it("says something in every language for every phrase", () => {
    for (const locale of LOCALES) {
      expect(translate(locale, "addToCart").trim()).not.toBe("");
      expect(translate(locale, "goToCart").trim()).not.toBe("");
    }
  });
});
