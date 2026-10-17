// @vitest-environment jsdom
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/marketplace/shop",
}));

import GoodsServiceCard from "@/app/catalogue/products-and-services/GoodsServiceCard";
import GoodsServiceFormDialog from "@/app/catalogue/products-and-services/GoodsServiceFormDialog";
import ShopClient from "@/app/marketplace/shop/ShopClient";
import ProductClient from "@/app/marketplace/shop/[id]/ProductClient";
import { resetShopFilters } from "@/app/marketplace/shop/filters-store";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { installCatalogueServer, seedItems } from "./helpers/catalogue-server";

installCatalogueServer();


/**
 * A service the way Urban Company lists one: how long it takes, whether someone
 * comes to you, what the price covers, where they travel and when they work.
 */
const SERVICE_FIELDS = {
  serviceDuration: "90",
  serviceLocation: "at-customer" as const,
  serviceIncludes: "Deep clean of the unit\nGas top-up if needed",
  serviceArea: "Jayanagar, JP Nagar",
  serviceAvailability: "Mon–Sat, 9am–7pm",
  serviceCancellation: "Free to cancel up to 4 hours before the slot.",
};

function record(overrides: Partial<GoodsServiceRecord> = {}): GoodsServiceRecord {
  return {
    id: "id-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    type: "service",
    item: "AC service",
    hsn: "9987",
    category: "Appliance care",
    barcode: "",
    media: [],
    sellingPrice: "",
    taxRate: "18",
    primaryUnit: "",
    taxableValue: "100.00",
    tax: "18.00",
    invoiceValue: "118.00",
    total: "118.00",
    showInOnlineStore: true,
    notForSale: false,
    ...SERVICE_FIELDS,
    ...overrides,
  } as GoodsServiceRecord;
}

/** Put a catalogue in the store both the shop and the item page read from. */
function seed(records: GoodsServiceRecord[]) {
  return seedItems(records);
}

function renderCard(overrides: Partial<GoodsServiceRecord> = {}) {
  render(
    createElement(GoodsServiceCard, {
      record: record(overrides),
      serialNumber: 1,
      selected: false,
      onSelectedChange: vi.fn(),
      onEdit: vi.fn(),
      onClone: vi.fn(),
      onDelete: vi.fn(),
      onStock: vi.fn(),
      onPromote: vi.fn(),
      onPreview: vi.fn(),
    })
  );
}

describe("service details, on the seller's form", () => {
  it("is not asked of a product, whose shelf answers all of it", () => {
    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit: vi.fn(),
        initialValues: null,
      })
    );

    expect(screen.queryByText("Service Details")).toBeNull();
    expect(screen.queryByLabelText(/How long it takes/)).toBeNull();
  });

  it("appears once the item is a service, with every question open", async () => {
    const user = userEvent.setup();
    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit: vi.fn(),
        initialValues: null,
      })
    );

    await user.click(
      within(screen.getByRole("group", { name: "Item type" })).getByRole("button", {
        name: "service",
      })
    );

    await waitFor(() => expect(screen.getByText("Service Details")).toBeTruthy());
    expect(screen.getByLabelText(/How long it takes/)).toBeTruthy();
    expect(screen.getByLabelText("What's included")).toBeTruthy();
    expect(screen.getByLabelText("Areas you cover")).toBeTruthy();
    expect(screen.getByLabelText("When you take bookings")).toBeTruthy();
    expect(screen.getByLabelText("If a booking is called off")).toBeTruthy();
  });

  it("reads the duration back in the buyer's words while it is typed", async () => {
    const user = userEvent.setup();
    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit: vi.fn(),
        initialValues: null,
      })
    );

    await user.click(
      within(screen.getByRole("group", { name: "Item type" })).getByRole("button", {
        name: "service",
      })
    );

    // Nothing typed yet, so the seller is told what a blank field means rather
    // than being shown a duration that is not there.
    expect(
      screen.getByText("Left blank, the shop simply does not mention a duration.")
    ).toBeTruthy();

    await user.type(screen.getByLabelText(/How long it takes/), "90");

    // 90 minutes, not 90 hours — which is the mistake the read-back exists for.
    await waitFor(() =>
      expect(screen.getByText(/Buyers will see “1 hr 30 min”/)).toBeTruthy()
    );
  });

  it("leaves where it happens unanswered until the seller says", async () => {
    const user = userEvent.setup();
    render(
      createElement(GoodsServiceFormDialog, {
        open: true,
        onOpenChange: () => {},
        onSubmit: vi.fn(),
        initialValues: null,
      })
    );

    await user.click(
      within(screen.getByRole("group", { name: "Item type" })).getByRole("button", {
        name: "service",
      })
    );

    // Nothing is picked for the seller. A warranty happens nowhere in
    // particular, and a default would have the shop tell a buyer that someone is
    // coming to their house.
    const chosen = await waitFor(() =>
      screen.getByRole("radio", { name: "At the customer's place" })
    );
    for (const name of ["At the customer's place", "At our place", "Online"]) {
      expect(screen.getByRole("radio", { name }).getAttribute("aria-checked")).toBe(
        "false"
      );
    }
    expect(
      screen.getByText("Leave it unanswered and the shop does not mention a place.")
    ).toBeTruthy();

    await user.click(chosen);

    await waitFor(() => expect(chosen.getAttribute("aria-checked")).toBe("true"));

    // And a choice made by mistake can be taken back, which a radio group alone
    // has no way of doing.
    await user.click(screen.getByRole("button", { name: "Clear" }));

    await waitFor(() => expect(chosen.getAttribute("aria-checked")).toBe("false"));
  });
});

describe("service details, on the seller's card", () => {
  it("puts how long it takes and where it happens on the face of the card", () => {
    renderCard();

    expect(screen.getByText("1 hr 30 min")).toBeTruthy();
    // The seller's own side of the wording: it is the customer who is visited.
    expect(screen.getByText("At the customer's place")).toBeTruthy();
  });

  it("lists the single-line answers with the rest of the details", async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(screen.getByText("View details"));

    expect(screen.getByText("Duration")).toBeTruthy();
    expect(screen.getByText("Where")).toBeTruthy();
    expect(screen.getByText("Areas covered")).toBeTruthy();
    expect(screen.getByText("Jayanagar, JP Nagar")).toBeTruthy();
    expect(screen.getByText("Bookings taken")).toBeTruthy();
    expect(screen.getByText("Mon–Sat, 9am–7pm")).toBeTruthy();
  });

  it("says none of it on a product", async () => {
    const user = userEvent.setup();
    renderCard({ type: "product" });

    expect(screen.queryByText("1 hr 30 min")).toBeNull();
    expect(screen.queryByText("At the customer's place")).toBeNull();

    await user.click(screen.getByText("View details"));

    expect(screen.queryByText("Duration")).toBeNull();
    expect(screen.queryByText("Where")).toBeNull();
  });

  it("leaves out whatever the seller did not answer", async () => {
    const user = userEvent.setup();
    renderCard({ serviceDuration: "", serviceArea: "" });

    expect(screen.queryByText(/hr|min/)).toBeNull();
    expect(screen.getByText("At the customer's place")).toBeTruthy();

    await user.click(screen.getByText("View details"));

    expect(screen.queryByText("Duration")).toBeNull();
    expect(screen.queryByText("Areas covered")).toBeNull();
    expect(screen.getByText("Bookings taken")).toBeTruthy();
  });
});

describe("service details, in the shop", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetShopFilters();
  });

  it("shows how long it takes and where, on the card in the grid", async () => {
    await seed([record()]);
    render(createElement(ShopClient));

    await waitFor(() => expect(screen.getByText("AC service")).toBeTruthy());
    expect(screen.getByText("1 hr 30 min")).toBeTruthy();
    // The buyer's own side of the wording: it is their place that is visited.
    expect(screen.getByText("At your place")).toBeTruthy();
  });

  it("does not promise delivery on something nobody delivers", async () => {
    await seed([record(), record({ id: "id-2", item: "Ceiling fan", type: "product" })]);
    render(createElement(ShopClient));

    await waitFor(() => expect(screen.getByText("Ceiling fan")).toBeTruthy());

    // The estimate is real for a product and meaningless for a service, so it is
    // drawn once, not twice.
    expect(screen.getAllByText("Free delivery").length).toBe(1);
  });
});

describe("service details, on the item's own page", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("answers what the price covers, when and where", async () => {
    await seed([record()]);
    render(createElement(ProductClient, { id: "id-1" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "AC service" })).toBeTruthy()
    );

    // Above the price: the two questions a buyer asks first.
    expect(screen.getByText("1 hr 30 min")).toBeTruthy();
    expect(screen.getByText("At your place")).toBeTruthy();

    const brief = within(
      screen.getByRole("region", { name: "What this service includes" })
    );
    expect(brief.getByText("Deep clean of the unit")).toBeTruthy();
    expect(brief.getByText("Gas top-up if needed")).toBeTruthy();
    expect(brief.getByText("Bookings taken")).toBeTruthy();
    expect(brief.getByText("Mon–Sat, 9am–7pm")).toBeTruthy();
    expect(brief.getByText("Areas covered")).toBeTruthy();
    expect(brief.getByText("Jayanagar, JP Nagar")).toBeTruthy();
    expect(
      brief.getByText("Free to cancel up to 4 hours before the slot.")
    ).toBeTruthy();
  });

  it("says nothing about services on a product", async () => {
    await seed([record({ type: "product", item: "Ceiling fan" })]);
    render(createElement(ProductClient, { id: "id-1" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Ceiling fan" })).toBeTruthy()
    );

    expect(
      screen.queryByRole("region", { name: "What this service includes" })
    ).toBeNull();
    expect(screen.queryByText("1 hr 30 min")).toBeNull();
  });

  it("has no section of its own when the seller only gave the duration", async () => {
    // Duration and place are already above the price, so a section repeating
    // those two and nothing else would be a heading over nothing new.
    await seed([
      record({
        serviceIncludes: "",
        serviceArea: "",
        serviceAvailability: "",
        serviceCancellation: "",
      }),
    ]);
    render(createElement(ProductClient, { id: "id-1" }));

    await waitFor(() => expect(screen.getByText("1 hr 30 min")).toBeTruthy());

    expect(
      screen.queryByRole("region", { name: "What this service includes" })
    ).toBeNull();
  });
});
