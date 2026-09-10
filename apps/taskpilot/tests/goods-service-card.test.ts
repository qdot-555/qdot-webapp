// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import GoodsServiceCard from "@/app/catalogue/products-and-services/GoodsServiceCard";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

const record: GoodsServiceRecord = {
  id: "id-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  type: "product",
  item: "Desktop",
  sellingPrice: "200",
  sellingPriceTaxMode: "without",
  taxRate: "0",
  primaryUnit: "NOS",
  hsn: "111111",
  purchasePrice: "150",
  purchasePriceTaxMode: "with",
  barcode: "1468753869120",
  category: "Computers",
  description: "<p>Full desk setup</p>",
  media: [],
  taxableValue: "200.00",
  tax: "0.00",
  invoiceValue: "200.00",
  total: "200.00",
  discount: "10",
  discountMode: "percentage",
  lowStockAlert: "0",
  showInOnlineStore: true,
  notForSale: false,
};

function renderCard(
  overrides: Partial<GoodsServiceRecord> = {},
  onPromote = vi.fn()
) {
  render(
    createElement(GoodsServiceCard, {
      record: { ...record, ...overrides },
      serialNumber: 1,
      selected: false,
      onSelectedChange: vi.fn(),
      onEdit: vi.fn(),
      onClone: vi.fn(),
      onDelete: vi.fn(),
      onStock: vi.fn(),
      onPromote,
      onPreview: vi.fn(),
    })
  );
  return onPromote;
}

describe("goods & service card", () => {
  it("shows the description without its markup", () => {
    renderCard();
    expect(screen.getByText("Full desk setup")).toBeTruthy();
    expect(screen.queryByText(/<p>/)).toBeNull();
  });

  it("lists every detail that was filled in", async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(screen.getByText("View details"));

    // Scoped to the spec sheet: the card face carries a couple of these facts
    // too, so "somewhere on the card" would not prove the sheet has them.
    const details = within(screen.getByLabelText("Details of Desktop"));

    for (const label of [
      "HSN",
      "Taxable value",
      "Invoice value",
      "Tax (0%)",
      "Total",
      "Selling price",
      "Purchase price (with tax)",
      "Unit",
      "Category",
      "Barcode",
      "Discount",
    ]) {
      expect(details.getByText(label)).toBeTruthy();
    }

    expect(details.getByText("NOS NUMBERS")).toBeTruthy();
    expect(details.getByText("Computers")).toBeTruthy();
    expect(details.getByText("1468753869120")).toBeTruthy();
    expect(details.getByText("10%")).toBeTruthy();
  });

  it("leaves out the details that were never filled in", async () => {
    const user = userEvent.setup();
    renderCard({
      primaryUnit: "",
      category: "",
      barcode: "",
      purchasePrice: "",
      discount: "0",
      description: "",
    });

    await user.click(screen.getByText("View details"));

    const details = within(screen.getByLabelText("Details of Desktop"));
    expect(details.getByText("HSN")).toBeTruthy();
    for (const label of ["Unit", "Category", "Barcode", "Discount"]) {
      expect(details.queryByText(label)).toBeNull();
    }
  });

  it("says what it costs, what it is filed under and its code without opening anything", () => {
    renderCard();

    // A seller scanning the grid should not have to open three cards to find
    // the one they meant, so the glance-facts stay on the face of it.
    expect(screen.getByText("₹200.00")).toBeTruthy();
    expect(screen.getByText("per NOS")).toBeTruthy();
    expect(screen.getByText("Computers")).toBeTruthy();
    expect(screen.getByText("HSN 111111")).toBeTruthy();
  });

  /** Nothing to declare when the seller charges no tax on it. */
  it("only mentions tax when there is some in the figure", () => {
    renderCard();
    expect(screen.queryByText(/incl\./)).toBeNull();
  });

  it("shows the tax inside the total when there is any", () => {
    renderCard({ tax: "36.00", taxRate: "18", total: "236.00" });
    expect(screen.getByText("incl. ₹36.00 tax (18%)")).toBeTruthy();
  });

  /**
   * The shop reads those two flags, so the catalogue has to say when an item is
   * not reaching buyers — otherwise the only way to find out is to go and look.
   */
  it("flags an item that buyers cannot see", () => {
    renderCard({ showInOnlineStore: false });
    expect(screen.getByText("Not promoted")).toBeTruthy();
  });

  it("flags an item that is not for sale", () => {
    renderCard({ notForSale: true });
    expect(screen.getByText("Not for sale")).toBeTruthy();
  });

  it("says an item is in the shop once it is promoted", () => {
    renderCard();
    expect(screen.getByText("In shop")).toBeTruthy();
    expect(screen.queryByText("Not promoted")).toBeNull();
    expect(screen.queryByText("Not for sale")).toBeNull();
  });

  /**
   * Promotion is what decides whether a buyer ever sees an item, so it gets a
   * button of its own rather than a line in the overflow menu.
   */
  it("offers to promote an item that is not in the shop", async () => {
    const user = userEvent.setup();
    const onPromote = renderCard({ showInOnlineStore: false });

    await user.click(screen.getByRole("button", { name: /Promote to shop/ }));

    expect(onPromote).toHaveBeenCalledTimes(1);
  });

  it("offers to take a promoted item back out", async () => {
    const user = userEvent.setup();
    const onPromote = renderCard();

    expect(screen.queryByRole("button", { name: /Promote to shop/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Remove from shop/ }));

    expect(onPromote).toHaveBeenCalledTimes(1);
  });

  it("will not promote something marked not for sale", () => {
    renderCard({ showInOnlineStore: false, notForSale: true });

    const button = screen.getByRole("button", { name: /Promote to shop/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
