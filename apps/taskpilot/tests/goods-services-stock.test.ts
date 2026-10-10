// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

import { toast } from "sonner";
import GoodsServicesClient from "@/app/catalogue/products-and-services/GoodsServicesClient";
import {
  stockLevels,
  stockOf,
  stockStatus,
  tracksStock,
  type StockMovement,
} from "@/app/catalogue/products-and-services/stock-store";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();

const STOCK_KEY = "taskpilot:goods-services:stock:v1";

function seed(overrides: Partial<GoodsServiceRecord> = {}) {
  const record = {
    id: "id-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    item: "Copper pipe",
    type: "product",
    hsn: "7411",
    category: "Pipes",
    barcode: "",
    media: [],
    primaryUnit: "NOS",
    sellingPrice: "100",
    sellingPriceTaxMode: "without",
    taxRate: "0",
    taxableValue: "100.00",
    tax: "0.00",
    invoiceValue: "100.00",
    total: "100.00",
    ...overrides,
  };
  return seedItems([record as GoodsServiceRecord]);
}

function movements(): StockMovement[] {
  return JSON.parse(window.localStorage.getItem(STOCK_KEY) ?? "[]");
}

function move(rows: Partial<StockMovement>[]) {
  window.localStorage.setItem(
    STOCK_KEY,
    JSON.stringify(
      rows.map((row, i) => ({
        id: `mv-${i + 1}`,
        itemId: "id-1",
        kind: "in",
        quantity: "1",
        at: `2026-02-0${i + 1}T00:00:00.000Z`,
        ...row,
      }))
    )
  );
}

const mv = (over: Partial<StockMovement>): StockMovement => ({
  id: "mv",
  itemId: "id-1",
  kind: "in",
  quantity: "1",
  at: "2026-02-01T00:00:00.000Z",
  ...over,
});

describe("stock levels", () => {
  it("adds what came in and takes off what went out", () => {
    const rows = [
      mv({ id: "a", kind: "in", quantity: "10" }),
      mv({ id: "b", kind: "out", quantity: "4" }),
      mv({ id: "c", kind: "in", quantity: "2.5" }),
    ];
    expect(stockOf(rows, "id-1")).toBe(8.5);
  });

  /**
   * The whole point of keeping movements rather than a number: an item nobody has
   * counted has no level, and must not read as "0" — that would put "Out of
   * stock" on every item in a catalogue the seller never counted.
   */
  it("has no level at all for an item nobody has counted", () => {
    expect(stockOf([], "id-1")).toBeNull();
    expect(stockStatus(null)).toBe("untracked");
    expect(stockLevels([]).has("id-1")).toBe(false);
  });

  it("counts each item on its own", () => {
    const levels = stockLevels([
      mv({ id: "a", itemId: "id-1", quantity: "3" }),
      mv({ id: "b", itemId: "id-2", quantity: "7" }),
    ]);
    expect(levels.get("id-1")).toBe(3);
    expect(levels.get("id-2")).toBe(7);
  });

  it("ignores a quantity that is not a usable number", () => {
    expect(stockOf([mv({ quantity: "abc" })], "id-1")).toBe(0);
  });

  it("reads a counted zero as out of stock", () => {
    expect(stockStatus(0)).toBe("out");
  });

  /** Low is the seller's own threshold; we do not guess one for their trade. */
  it("calls stock low only against a threshold the seller set", () => {
    expect(stockStatus(3, "5")).toBe("low");
    expect(stockStatus(6, "5")).toBe("in");
    expect(stockStatus(3, "0")).toBe("in");
    expect(stockStatus(3, undefined)).toBe("in");
  });

  /** A service is done, not stocked. */
  it("does not count services", () => {
    const service = { type: "service" } as GoodsServiceRecord;
    const product = { type: "product" } as GoodsServiceRecord;
    expect(tracksStock(service)).toBe(false);
    expect(tracksStock(product)).toBe(true);
  });
});

describe("stock in and stock out", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(toast.error).mockClear();
  });

  /** The card's own overflow menu, which is what the grid view offers. */
  async function openMenu(user: ReturnType<typeof userEvent.setup>) {
    render(createElement(GoodsServicesClient));
    await user.click(
      screen.getByRole("button", { name: "More actions for Copper pipe" })
    );
  }

  it("says nothing about a shelf until the seller counts it", async () => {
    await seed();
    render(createElement(GoodsServicesClient));
    expect(screen.getByText("Not counted")).toBeTruthy();
  });

  it("writes what came in, and shows it on the item", async () => {
    const user = userEvent.setup();
    await seed();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Stock In" }));

    await user.type(screen.getByLabelText(/Quantity/), "12");
    await user.type(screen.getByLabelText(/Reason/), "Purchase invoice 104");
    await user.click(screen.getByRole("button", { name: "Stock In" }));

    await waitFor(() => expect(movements()).toHaveLength(1));
    expect(movements()[0]).toMatchObject({
      itemId: "id-1",
      kind: "in",
      quantity: "12",
      note: "Purchase invoice 104",
    });
    // The chip on the card, in the seller's own unit.
    expect(await screen.findByText(/In stock/)).toBeTruthy();
    expect(screen.getByText("· 12 NOS")).toBeTruthy();
  });

  it("takes what went out back off the shelf", async () => {
    const user = userEvent.setup();
    await seed();
    move([{ kind: "in", quantity: "10" }]);
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Stock Out" }));

    await user.type(screen.getByLabelText(/Quantity/), "4");
    await user.click(screen.getByRole("button", { name: "Stock Out" }));

    await waitFor(() => expect(movements()).toHaveLength(2));
    expect(screen.getByText("· 6 NOS")).toBeTruthy();
  });

  /**
   * A shelf cannot go below empty. Letting it would hide which of the two counts
   * was the wrong one, which is the only thing worth knowing at that point.
   */
  it("refuses to take out more than is on hand", async () => {
    const user = userEvent.setup();
    await seed();
    move([{ kind: "in", quantity: "3" }]);
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Stock Out" }));

    await user.type(screen.getByLabelText(/Quantity/), "5");

    expect(screen.getByText("There are only 3 on hand.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Stock Out" }).hasAttribute("disabled")
    ).toBe(true);
    expect(movements()).toHaveLength(1);
  });

  it("says a counted-down item is out of stock rather than hiding it", async () => {
    await seed();
    move([
      { id: "a", kind: "in", quantity: "2" },
      { id: "b", kind: "out", quantity: "2" },
    ]);
    render(createElement(GoodsServicesClient));

    expect(screen.getByText("Out of stock")).toBeTruthy();
    expect(screen.getByText("Copper pipe")).toBeTruthy();
  });

  it("warns when the level drops to the seller's own threshold", async () => {
    await seed({ lowStockAlert: "5" });
    move([{ kind: "in", quantity: "4" }]);
    render(createElement(GoodsServicesClient));

    expect(screen.getByText("Low stock")).toBeTruthy();
  });

  /** Nothing to stock, so the menu does not offer it. */
  it("offers no stock entries on a service", async () => {
    const user = userEvent.setup();
    await seed({ type: "service", item: "Pipe fitting" });
    render(createElement(GoodsServicesClient));
    await user.click(
      screen.getByRole("button", { name: "More actions for Pipe fitting" })
    );

    expect(await screen.findByRole("menuitem", { name: "Clone" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Stock In" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Stock Out" })).toBeNull();
    expect(screen.queryByText("Not counted")).toBeNull();
  });

  /** Clone and Delete sit in the same menu, in both views. */
  it("clones from the card menu", async () => {
    const user = userEvent.setup();
    await seed();
    await openMenu(user);
    await user.click(await screen.findByRole("menuitem", { name: "Clone" }));

    expect(await screen.findByText("Copper pipe (Copy)")).toBeTruthy();
    // The copy starts with an empty shelf: it is a different row, not the same
    // stock counted twice.
    expect(screen.getAllByText("Not counted")).toHaveLength(2);
  });
});
