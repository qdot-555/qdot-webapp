// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}));

import GoodsServicesClient from "@/app/catalogue/products-and-services/GoodsServicesClient";
import GoodsServiceFormDialog from "@/app/catalogue/products-and-services/GoodsServiceFormDialog";
import {
  duplicateIds,
  nameTaken,
} from "@/app/catalogue/products-and-services/duplicates";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { installCatalogueServer, seedItems, storedItems } from "./helpers/catalogue-server";

installCatalogueServer();

/** A record with only the fields these tests care about filled in. */
function record(id: string, item: string): GoodsServiceRecord {
  return {
    id,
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
  } as GoodsServiceRecord;
}

/** Put a catalogue of these names in the store the page reads from. */
function seed(names: string[]) {
  const records = names.map((name, i) => record(`id-${i + 1}`, name));
  return seedItems(records);
}

function stored(): GoodsServiceRecord[] {
  return storedItems();
}

/** Deleting is a move to the Deleted tab, so the catalogue is the unstamped rows. */
function live(): GoodsServiceRecord[] {
  return stored().filter((r) => !r.deletedAt);
}

describe("duplicateIds", () => {
  it("flags the repeat and leaves the first one alone", () => {
    const ids = duplicateIds([
      record("a", "Ear phone"),
      record("b", "Desktop"),
      record("c", "Ear phone"),
    ]);
    expect([...ids]).toEqual(["c"]);
  });

  it("matches names whatever their case or padding", () => {
    const ids = duplicateIds([record("a", "Ear phone"), record("b", "  EAR PHONE ")]);
    expect([...ids]).toEqual(["b"]);
  });

  it("flags every repeat past the first, so one pass clears them all", () => {
    const ids = duplicateIds([
      record("a", "Cable"),
      record("b", "Cable"),
      record("c", "Cable"),
    ]);
    expect([...ids]).toEqual(["b", "c"]);
  });

  it("treats a clone as what it is: a different name", () => {
    // "(Copy)" is part of the name, so a clone is only a duplicate once its name
    // has been edited back to the original's.
    const ids = duplicateIds([
      record("a", "Ear phone"),
      record("b", "Ear phone (Copy)"),
    ]);
    expect(ids.size).toBe(0);
  });

  it("says nothing about unnamed rows", () => {
    const ids = duplicateIds([record("a", ""), record("b", "   ")]);
    expect(ids.size).toBe(0);
  });
});

describe("nameTaken", () => {
  const records = [record("a", "Ear phone"), record("b", "Desktop")];

  it("spots a name another item already uses", () => {
    expect(nameTaken(records, "ear phone")).toBe(true);
  });

  it("lets the item being edited keep its own name", () => {
    expect(nameTaken(records, "Ear phone", "a")).toBe(false);
  });

  it("has nothing to say about an empty name", () => {
    expect(nameTaken(records, "  ")).toBe(false);
  });
});

// ---------------------------------------------------------------------------

const openActions = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Actions" }));

describe("duplicates in the catalogue", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("badges the repeat in the card grid, not the original", async () => {
    await seed(["Ear phone", "Ear phone"]);
    render(createElement(GoodsServicesClient));

    // One badge for two items with the same name: the second one.
    expect(screen.getAllByText("Duplicate")).toHaveLength(1);
  });

  it("badges the repeat in list view too", async () => {
    const user = userEvent.setup();
    await seed(["Ear phone", "Ear phone"]);
    render(createElement(GoodsServicesClient));

    await user.click(screen.getByTitle("List view"));

    await waitFor(() => expect(screen.getAllByText("Duplicate")).toHaveLength(1));
  });

  it("leaves every card unbadged when the names are all different", async () => {
    await seed(["Ear phone", "Desktop"]);
    render(createElement(GoodsServicesClient));

    expect(screen.queryByText("Duplicate")).toBeNull();
  });

  it("moves the repeats to the Deleted tab, keeping the first of each name", async () => {
    const user = userEvent.setup();
    await seed(["Ear phone", "Desktop", "Ear phone", "Desktop"]);
    render(createElement(GoodsServicesClient));

    await openActions(user);
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove Duplicates (2)" })
    );

    // Nothing goes until the confirmation is answered.
    expect(await screen.findByText("Remove 2 duplicates?")).toBeTruthy();
    expect(live()).toHaveLength(4);

    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(live()).toHaveLength(2));
    expect(live().map((r) => r.id)).toEqual(["id-1", "id-2"]);
    // The repeats are recoverable rather than gone.
    expect(stored().filter((r) => r.deletedAt).map((r) => r.id)).toEqual([
      "id-3",
      "id-4",
    ]);
  });

  it("says so rather than offering the action when there is nothing to remove", async () => {
    const user = userEvent.setup();
    await seed(["Ear phone", "Desktop"]);
    render(createElement(GoodsServicesClient));

    await openActions(user);

    const entry = await screen.findByRole("menuitem", { name: "No Duplicates" });
    expect(entry.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("the item form on a name already in use", () => {
  it("warns while the name is typed, without blocking the save", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit,
        initialValues: null,
        isNameTaken: (name: string) => name.trim().toLowerCase() === "ear phone",
      })
    );

    await user.type(screen.getByLabelText("*Product Name"), "Ear phone");

    expect(
      await screen.findByText(/Another item is already called/)
    ).toBeTruthy();

    // A warning, not a rule — two items may legitimately share a name.
    await user.type(screen.getByLabelText("*HSN/SAC"), "7304");
    await user.click(screen.getAllByRole("button", { name: "Add Item" })[0]);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it("stays quiet on a name nothing else uses", async () => {
    const user = userEvent.setup();

    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit: vi.fn(),
        initialValues: null,
        isNameTaken: (name: string) => name.trim().toLowerCase() === "ear phone",
      })
    );

    await user.type(screen.getByLabelText("*Product Name"), "Desktop");

    expect(screen.queryByText(/Another item is already called/)).toBeNull();
  });
});
