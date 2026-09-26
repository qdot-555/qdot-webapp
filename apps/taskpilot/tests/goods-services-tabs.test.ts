// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

import GoodsServicesClient from "@/app/catalogue/products-and-services/GoodsServicesClient";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import type { CollectionKind } from "@/app/catalogue/products-and-services/collections-store";
import {
  installCatalogueServer,
  seedCollection,
  seedItems,
  storedCollection,
  storedItems,
} from "./helpers/catalogue-server";

installCatalogueServer();

/** The lists `stored()` can read back from the catalogue server. */
const ITEMS = "items";
const CATEGORIES: CollectionKind = "category";
const GROUPS: CollectionKind = "group";
const PRICE_LISTS: CollectionKind = "price_list";

function seed(count: number) {
  const records = Array.from({ length: count }, (_, i) => ({
    id: `id-${i + 1}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    item: `Item ${i + 1}`,
    type: "product",
    hsn: "7304",
    category: "Pipes",
    barcode: "",
    media: [],
    sellingPrice: "100",
    sellingPriceTaxMode: "without",
    taxRate: "18",
    taxableValue: "100.00",
    tax: "18.00",
    invoiceValue: "118.00",
    total: "118.00",
  }));
  return seedItems(records as unknown as GoodsServiceRecord[]);
}

function stored(list: typeof ITEMS | CollectionKind = ITEMS) {
  return (list === ITEMS ? storedItems() : storedCollection(list)) as any[];
}

function items(): GoodsServiceRecord[] {
  return stored() as GoodsServiceRecord[];
}

/** The catalogue: what the Items tab and the shop see. */
function live() {
  return items().filter((r) => !r.deletedAt);
}

const user = () => userEvent.setup();

const openTab = async (u: ReturnType<typeof userEvent.setup>, name: string) =>
  u.click(screen.getByRole("tab", { name: new RegExp(`^${name}`) }));

const confirm = (u: ReturnType<typeof userEvent.setup>) =>
  u.click(screen.getByRole("button", { name: "Delete" }));

/** Delete one item from the Items tab, through the row's own menu. */
async function deleteItem(u: ReturnType<typeof userEvent.setup>, name: string) {
  await u.click(screen.getByTitle("List view"));
  await u.click(screen.getByRole("button", { name: `More actions for ${name}` }));
  await u.click(await screen.findByRole("menuitem", { name: "Delete" }));
  await confirm(u);
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("the tabs across Products & Services", () => {
  it("offers all five, counted, and opens on Items", async () => {
    await seed(2);
    render(createElement(GoodsServicesClient));

    const names = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(names).toEqual(["Items2", "Categories1", "Groups", "Price Lists", "Deleted"]);
    expect(screen.getByRole("tab", { name: /^Items/ }).getAttribute("aria-selected")).toBe(
      "true"
    );
  });
});

describe("what each tier of access can reach", () => {
  it("shows a viewer the catalogue and none of the buttons that change it", async () => {
    const u = user();
    await seed(2);
    render(
      createElement(GoodsServicesClient, {
        permissions: { view: true, edit: false, purge: false },
      })
    );

    // Said out loud, so nobody hunts for a button that was never theirs.
    expect(screen.getByText("View only")).toBeTruthy();
    expect(screen.getByText("Item 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /New Item/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /More actions for Item 1/ })).toBeNull();

    await openTab(u, "Categories");
    expect(screen.queryByRole("button", { name: "Add Category" })).toBeNull();
    expect(await screen.findByText("Pipes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit category Pipes" })).toBeNull();

    await openTab(u, "Groups");
    expect(screen.queryByRole("button", { name: "Add Group" })).toBeNull();

    await openTab(u, "Price Lists");
    expect(screen.queryByRole("button", { name: "Add Price List" })).toBeNull();
  });

  it("lets a member restore from the bin but not empty it", async () => {
    const u = user();
    await seed(2);
    // Deleted by someone else; a member arrives to a bin with a row in it.
    const records = items();
    records[0].deletedAt = "2026-02-01T00:00:00.000Z";
    await seedItems(records);

    render(
      createElement(GoodsServicesClient, {
        permissions: { view: true, edit: true, purge: false },
      })
    );
    await openTab(u, "Deleted");

    expect(await screen.findByRole("button", { name: "Restore Item 1" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Delete Item 1 permanently" })
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Empty/ })).toBeNull();

    await u.click(screen.getByRole("button", { name: "Restore Item 1" }));
    await waitFor(() => expect(live()).toHaveLength(2));
  });
});

describe("the Deleted tab", () => {
  it("takes a deleted item, and gives it back the way it was", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));

    await deleteItem(u, "Item 1");
    await waitFor(() => expect(live()).toHaveLength(1));

    // Out of the catalogue, waiting in the bin rather than gone.
    await openTab(u, "Deleted");
    expect(await screen.findByText("Item 1")).toBeTruthy();

    await u.click(screen.getByRole("button", { name: "Restore Item 1" }));

    await waitFor(() => expect(live()).toHaveLength(2));
    expect(await screen.findByText("Nothing deleted")).toBeTruthy();
    // And it comes back with everything it had.
    expect(live().find((r) => r.id === "id-1")?.total).toBe("118.00");

    await openTab(u, "Items");
    expect(await screen.findByText("Item 1")).toBeTruthy();
  });

  it("removes an item for good only on the second, deliberate delete", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));

    await deleteItem(u, "Item 1");
    await openTab(u, "Deleted");
    await u.click(
      await screen.findByRole("button", { name: "Delete Item 1 permanently" })
    );

    // Still there until the second confirmation is answered.
    expect(await screen.findByText("Delete “Item 1” permanently?")).toBeTruthy();
    expect(items()).toHaveLength(2);

    await confirm(u);

    await waitFor(() => expect(items()).toHaveLength(1));
    expect(items()[0].id).toBe("id-2");
  });

  it("empties in one go, and keeps the bin through an unrelated write", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));

    await deleteItem(u, "Item 1");

    // Cloning writes the catalogue back; the deleted row must ride through it.
    await u.click(screen.getByRole("button", { name: "More actions for Item 2" }));
    await u.click(await screen.findByRole("menuitem", { name: "Clone" }));
    await waitFor(() => expect(live()).toHaveLength(2));
    expect(items().filter((r) => r.deletedAt).map((r) => r.id)).toEqual(["id-1"]);

    await openTab(u, "Deleted");
    await u.click(await screen.findByRole("button", { name: /Empty/ }));
    await confirm(u);

    await waitFor(() => expect(items().some((r) => r.deletedAt)).toBe(false));
    expect(live()).toHaveLength(2);
  });
});

describe("the Categories tab", () => {
  it("counts the categories items already use, and takes new ones", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Categories");

    const pipes = (await screen.findByText("Pipes")).closest("tr")!;
    expect(within(pipes).getByText("2")).toBeTruthy();

    await u.click(screen.getByRole("button", { name: "Add Category" }));
    await u.type(await screen.findByLabelText("Category"), "Valves");
    await u.type(screen.getByLabelText(/Description/), "Brass valves");
    await u.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(stored(CATEGORIES)).toHaveLength(1));
    expect(stored(CATEGORIES)[0]).toMatchObject({
      name: "Valves",
      description: "Brass valves",
    });
    // Added but unused, so it is listed with nothing against it.
    const valves = screen.getByText("Valves").closest("tr")!;
    expect(within(valves).getByText("0")).toBeTruthy();
    expect(within(valves).getByText("Brass valves")).toBeTruthy();
  });

  it("narrows the list from the search box", async () => {
    const u = user();
    await seed(2);
    await seedCollection(CATEGORIES, [
      { id: "c-1", name: "Valves", description: "Brass", createdAt: "2026-01-01" },
    ]);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Categories");

    await u.type(screen.getByLabelText("Search categories"), "valv");

    await waitFor(() => expect(screen.queryByText("Pipes")).toBeNull());
    expect(screen.getByText("Valves")).toBeTruthy();
  });

  it("takes the items with it when a category is renamed", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Categories");

    await u.click(await screen.findByRole("button", { name: "Edit category Pipes" }));
    const field = screen.getByLabelText("Rename Pipes");
    await u.clear(field);
    await u.type(field, "Tubes{Enter}");

    await waitFor(() =>
      expect(live().every((r) => r.category === "Tubes")).toBe(true)
    );
    expect(screen.getByText("Tubes")).toBeTruthy();
  });

  it("keeps the items when the category itself is deleted", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Categories");

    await u.click(await screen.findByRole("button", { name: "Delete category Pipes" }));
    // Said out loud, because this is the bit that looks dangerous and is not.
    expect(
      await screen.findByText(/The items themselves stay in your catalogue/)
    ).toBeTruthy();
    await confirm(u);

    await waitFor(() => expect(live().every((r) => r.category === "")).toBe(true));
    expect(live()).toHaveLength(2);
  });
});

describe("the Groups tab", () => {
  it("bundles items, and drops the bundle without touching them", async () => {
    const u = user();
    await seed(2);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Groups");

    await u.click(screen.getByRole("button", { name: "Add Group" }));
    await u.type(await screen.findByLabelText("Group"), "Starter kit");
    await u.click(screen.getByRole("button", { name: "Add" }));

    // A new group opens on its item list — an empty group is no use.
    await u.click(await screen.findByLabelText("Item 1 in Starter kit"));

    await waitFor(() => expect(stored(GROUPS)[0].itemIds).toEqual(["id-1"]));

    await u.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("1 item")).toBeTruthy();

    await u.click(screen.getByRole("button", { name: "Delete group Starter kit" }));
    await confirm(u);

    await waitFor(() => expect(stored(GROUPS)).toHaveLength(0));
    expect(live()).toHaveLength(2);
  });
});

describe("the Price Lists tab", () => {
  it("works a rule out against every priced item, leaving the items alone", async () => {
    const u = user();
    await seed(1);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Price Lists");

    await u.click(screen.getByRole("button", { name: "Add Price List" }));
    await u.type(await screen.findByLabelText("Price list"), "Wholesale");
    await u.click(within(screen.getByRole("group", { name: "Adjustment" })).getByText("Decrease"));
    await u.type(screen.getByLabelText("Percent"), "10");
    await u.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(stored(PRICE_LISTS)).toHaveLength(1));
    expect(await screen.findByText("10% below selling price")).toBeTruthy();
    // 118.00 less a tenth, worked out rather than written back to the item.
    expect(
      screen.getByLabelText("Wholesale price for Item 1").textContent
    ).toBe("₹106.20");
    expect(live()[0].total).toBe("118.00");
  });

  it("says what is wrong instead of saving half a rule", async () => {
    const u = user();
    await seed(1);
    render(createElement(GoodsServicesClient));
    await openTab(u, "Price Lists");

    await u.click(screen.getByRole("button", { name: "Add Price List" }));
    await u.type(await screen.findByLabelText("Price list"), "Wholesale");
    await u.type(screen.getByLabelText("Percent"), "ten");
    await u.click(screen.getByRole("button", { name: "Add" }));

    const { toast } = await import("sonner");
    await waitFor(() =>
      expect(vi.mocked(toast.error)).toHaveBeenCalledWith(
        "Enter a valid number (up to 2 decimals)"
      )
    );
    expect(stored(PRICE_LISTS)).toHaveLength(0);
  });
});
