// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import GoodsServicesClient from "@/app/catalogue/products-and-services/GoodsServicesClient";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

installCatalogueServer();

/** Put `count` items in the store the page reads from. */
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
    taxableValue: "100.00",
    tax: "18.00",
    invoiceValue: "118.00",
    total: "118.00",
  }));
  return seedItems(records as unknown as GoodsServiceRecord[]);
}

/** The columns only exist in list view; the page opens on the card grid. */
async function renderList(user: ReturnType<typeof userEvent.setup>) {
  render(createElement(GoodsServicesClient));
  await user.click(screen.getByTitle("List view"));
}

describe("goods & services list", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("pages the table ten rows at a time", async () => {
    const user = userEvent.setup();
    await seed(12);
    await renderList(user);

    expect(screen.getByText("Item 1")).toBeTruthy();
    expect(screen.queryByText("Item 11")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeTruthy();
    expect(screen.getByText("Showing 1–10 of 12")).toBeTruthy();

    await user.click(screen.getByLabelText("Next page"));

    await waitFor(() => expect(screen.getByText("Item 11")).toBeTruthy());
    expect(screen.queryByText("Item 1")).toBeNull();
    expect(screen.getByText("2 / 2")).toBeTruthy();
  });

  it("filters as you search", async () => {
    const user = userEvent.setup();
    await seed(12);
    await renderList(user);

    await user.type(screen.getByLabelText("Search items"), "Item 12");

    await waitFor(() => expect(screen.queryByText("Item 3")).toBeNull());
    expect(screen.getByText("Item 12")).toBeTruthy();
    expect(screen.getByText("Showing 1–1 of 1")).toBeTruthy();
  });

  it("clones an item next to the original", async () => {
    const user = userEvent.setup();
    await seed(1);
    await renderList(user);

    await user.click(screen.getByLabelText("More actions for Item 1"));
    await user.click(await screen.findByRole("menuitem", { name: "Clone" }));

    await waitFor(() => expect(screen.getByText("Item 1 (Copy)")).toBeTruthy());
    expect(screen.getByText("Showing 1–2 of 2")).toBeTruthy();
  });

  /**
   * Nothing reaches buyers until the seller says so, so the row carries the one
   * control that decides it and the header says how many made it.
   */
  it("promotes a row to the shop, and takes it back out", async () => {
    const user = userEvent.setup();
    await seed(1);
    await renderList(user);

    // Seeded items are unpromoted, the way a newly added one is.
    expect(screen.getByText("Not promoted")).toBeTruthy();
    expect(screen.queryByText(/1 in shop/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Promote" }));

    await waitFor(() => expect(screen.getByText("In shop")).toBeTruthy());
    expect(screen.getByText(/1 in shop/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() => expect(screen.getByText("Not promoted")).toBeTruthy());
    expect(screen.queryByText(/1 in shop/)).toBeNull();
  });
});
