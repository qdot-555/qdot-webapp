// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

import GoodsServicesClient from "@/app/catalogue/products-and-services/GoodsServicesClient";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { installCatalogueServer, seedItems, storedItems } from "./helpers/catalogue-server";

installCatalogueServer();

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

function stored(): GoodsServiceRecord[] {
  return storedItems();
}

/** Deleting is a move to the Deleted tab, so the catalogue is the unstamped rows. */
function live(): GoodsServiceRecord[] {
  return stored().filter((r) => !r.deletedAt);
}

/** The checkboxes the bulk actions need only exist in list view. */
async function renderList(user: ReturnType<typeof userEvent.setup>) {
  render(createElement(GoodsServicesClient));
  await user.click(screen.getByTitle("List view"));
}

const openActions = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Actions" }));

/** Menu labels carry a count once something is ticked, so match on the prefix. */
const clickAction = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string
) => {
  await openActions(user);
  await user.click(
    await screen.findByRole("menuitem", { name: new RegExp(`^${name}`) })
  );
};

const confirm = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Delete" }));

describe("goods & services actions menu", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("deletes the ticked items, and only after confirmation", async () => {
    const user = userEvent.setup();
    await seed(2);
    await renderList(user);

    await user.click(screen.getByLabelText("Select Item 1"));
    await clickAction(user, "Bulk Delete");

    // Nothing goes until the confirmation is answered.
    expect(await screen.findByText("Delete this item?")).toBeTruthy();
    expect(live()).toHaveLength(2);

    await confirm(user);

    await waitFor(() => expect(live()).toHaveLength(1));
    expect(live()[0].id).toBe("id-2");
    expect(screen.queryByText("Item 1")).toBeNull();
    expect(screen.getByText("Item 2")).toBeTruthy();
    // Out of the catalogue, but stamped and kept rather than thrown away.
    expect(stored().find((r) => r.id === "id-1")?.deletedAt).toBeTruthy();
  });

  it("recalculates the totals a bulk edit changes", async () => {
    const user = userEvent.setup();
    await seed(2);
    await renderList(user);

    await user.click(screen.getByLabelText("Select Item 1"));
    await clickAction(user, "Bulk Edit");

    const price = await screen.findByLabelText("Selling Price");
    await user.clear(price);
    await user.type(price, "200");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      const edited = stored().find((r) => r.id === "id-1");
      expect(edited?.sellingPrice).toBe("200");
      expect(edited?.tax).toBe("36.00");
      expect(edited?.total).toBe("236.00");
    });
    // Untouched items keep their amounts.
    expect(stored().find((r) => r.id === "id-2")?.total).toBe("118.00");
  });

  it("selects from the card grid as well as the table", async () => {
    const user = userEvent.setup();
    await seed(2);
    // No switch to list view: the grid is what the page opens on.
    render(createElement(GoodsServicesClient));

    await user.click(screen.getByLabelText("Select Item 1"));
    await openActions(user);

    // The count on the label is how the menu shows what it will act on.
    await user.click(await screen.findByRole("menuitem", { name: "Bulk Delete (1)" }));
    await confirm(user);

    await waitFor(() => expect(live()).toHaveLength(1));
    expect(live()[0].id).toBe("id-2");
  });

  it("ticks every item on the page from the grid's select all", async () => {
    const user = userEvent.setup();
    await seed(2);
    render(createElement(GoodsServicesClient));

    await user.click(screen.getByLabelText("Select all items on this page"));

    expect(await screen.findByText("2 selected")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));

    await waitFor(() => expect(screen.queryByText("2 selected")).toBeNull());
  });

  it("acts on everything shown when nothing is ticked", async () => {
    const user = userEvent.setup();
    await seed(3);
    await renderList(user);

    // A filter narrows what "everything shown" means.
    await user.type(screen.getByLabelText("Search items"), "Item 2");
    await waitFor(() => expect(screen.getByText("Showing 1–1 of 1")).toBeTruthy());

    await clickAction(user, "Bulk Delete");
    await confirm(user);

    // Only the filtered row went; the two the filter hid are untouched.
    await waitFor(() => expect(live()).toHaveLength(2));
    expect(live().map((r) => r.id)).toEqual(["id-1", "id-3"]);
  });

  it("leaves the actions reachable, and only disables them on an empty list", async () => {
    const user = userEvent.setup();
    await seed(1);
    await renderList(user);
    await openActions(user);

    for (const name of ["Bulk Edit", "Download Items", "Bulk Delete"]) {
      const item = await screen.findByRole("menuitem", {
        name: new RegExp(`^${name}`),
      });
      expect(item.getAttribute("aria-disabled")).not.toBe("true");
    }

    // Nothing in the list, nothing for any of them to work on.
    await user.keyboard("{Escape}");
    await user.type(screen.getByLabelText("Search items"), "no such item");
    await openActions(user);

    for (const name of ["Bulk Edit", "Download Items", "Bulk Delete"]) {
      const item = await screen.findByRole("menuitem", {
        name: new RegExp(`^${name}`),
      });
      expect(item.getAttribute("aria-disabled")).toBe("true");
    }
  });
});
