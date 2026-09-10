import { describe, expect, it } from "vitest";
import {
  buildCartLines,
  cartTotals,
  invoiceDiscount,
  isBuyable,
  orderSummary,
  shopStatusLabel,
  sortShopItems,
  unitAmounts,
} from "@/app/marketplace/shop/cart-math";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

function record(over: Partial<GoodsServiceRecord> = {}): GoodsServiceRecord {
  return {
    id: "id-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    item: "Desktop",
    hsn: "8471",
    media: [],
    taxableValue: "100.00",
    tax: "18.00",
    invoiceValue: "118.00",
    total: "118.00",
    // Promoted, so the cart tests are about the arithmetic rather than about
    // which items reached the shop.
    showInOnlineStore: true,
    ...over,
  } as GoodsServiceRecord;
}

describe("unitAmounts", () => {
  it("uses the invoice amounts the form worked out", () => {
    expect(unitAmounts(record())).toEqual({
      taxable: 100,
      tax: 18,
      total: 118,
    });
  });

  it("splits the selling price when a record has no stored amounts", () => {
    const amounts = unitAmounts(
      record({
        taxableValue: "",
        tax: "",
        invoiceValue: "",
        total: "",
        sellingPrice: "200",
        sellingPriceTaxMode: "without",
        taxRate: "18",
      })
    );

    expect(amounts).toEqual({ taxable: 200, tax: 36, total: 236 });
  });

  it("backs the tax out of a tax-inclusive price", () => {
    const amounts = unitAmounts(
      record({
        total: "",
        taxableValue: "",
        tax: "",
        sellingPrice: "118",
        sellingPriceTaxMode: "with",
        taxRate: "18",
      })
    );

    expect(amounts?.taxable).toBe(100);
    expect(amounts?.total).toBe(118);
  });

  it("says nothing rather than zero when the seller left no price", () => {
    expect(
      unitAmounts(
        record({ total: "", taxableValue: "", tax: "", sellingPrice: "" })
      )
    ).toBeNull();
  });

  it("keeps the parts adding up when the taxable value was left blank", () => {
    // Total typed, taxable value skipped: the breakdown a buyer is shown has to
    // still come to the ₹200 they are being charged.
    const amounts = unitAmounts(
      record({ total: "200.00", taxableValue: "", tax: "" })
    );
    expect(amounts).toEqual({ taxable: 200, tax: 0, total: 200 });
  });

  it("does not read the form's untouched 0.00 as goods worth nothing", () => {
    const amounts = unitAmounts(
      record({ total: "200.00", taxableValue: "0.00", tax: "0.00" })
    );
    expect(amounts).toEqual({ taxable: 200, tax: 0, total: 200 });
  });

  it("works the taxable value back out of the total when only the tax is known", () => {
    const amounts = unitAmounts(
      record({ total: "236.00", taxableValue: "", tax: "36.00" })
    );
    expect(amounts).toEqual({ taxable: 200, tax: 36, total: 236 });
  });

  it("leaves a genuinely free item at zero", () => {
    const amounts = unitAmounts(
      record({ total: "0.00", taxableValue: "0.00", tax: "0.00" })
    );
    expect(amounts).toEqual({ taxable: 0, tax: 0, total: 0 });
  });
});

describe("isBuyable", () => {
  it("shows what the seller promoted", () => {
    expect(isBuyable(record())).toBe(true);
  });

  it("keeps out anything not promoted, saved before promotion existed included", () => {
    expect(isBuyable(record({ showInOnlineStore: false }))).toBe(false);
    // A record from before the flag existed counts as unpromoted: the seller
    // decides what goes on the shelf, not the upgrade.
    expect(isBuyable(record({ showInOnlineStore: undefined }))).toBe(false);
  });

  it("lets not-for-sale override the promotion", () => {
    expect(isBuyable(record({ notForSale: true }))).toBe(false);
  });

  it("says why an item is missing from the shop, and nothing when it is not", () => {
    expect(shopStatusLabel(record())).toBeNull();
    expect(shopStatusLabel(record({ showInOnlineStore: false }))).toBe(
      "Not promoted"
    );
    expect(shopStatusLabel(record({ notForSale: true }))).toBe("Not for sale");
  });
});

describe("the discount a seller recorded", () => {
  it("reports a percentage as a percentage", () => {
    expect(invoiceDiscount(record({ discount: "20", discountMode: "percentage" }))).toEqual({
      value: 20,
      mode: "percentage",
    });
  });

  it("reports a flat amount as an amount", () => {
    expect(invoiceDiscount(record({ discount: "200", discountMode: "amount" }))).toEqual({
      value: 200,
      mode: "amount",
    });
  });

  it("treats a missing mode as a percentage, the way the form defaults it", () => {
    expect(invoiceDiscount(record({ discount: "5", discountMode: undefined }))).toEqual({
      value: 5,
      mode: "percentage",
    });
  });

  it("says nothing when there is no discount to state", () => {
    expect(invoiceDiscount(record())).toBeNull();
    expect(invoiceDiscount(record({ discount: "0" }))).toBeNull();
    expect(invoiceDiscount(record({ discount: "" }))).toBeNull();
    expect(invoiceDiscount(record({ discount: "abc" }))).toBeNull();
    expect(invoiceDiscount(record({ discount: "-5" }))).toBeNull();
  });

  it("does not touch the price the buyer is charged", () => {
    // The point of the whole helper. The record carries one price and a discount
    // the seller gives when invoicing, so the unit price is the same discounted
    // or not — and there is no higher price hiding behind it to strike through.
    const plain = record();
    const discounted = record({ discount: "20", discountMode: "percentage" });

    expect(unitAmounts(discounted)).toEqual(unitAmounts(plain));
    expect(unitAmounts(discounted)?.total).toBe(118);
  });
});

describe("sortShopItems", () => {
  const catalogue = [
    record({ id: "a", item: "Bolt", total: "50.00", createdAt: "2026-01-01T00:00:00.000Z" }),
    record({ id: "b", item: "Anchor", total: "300.00", createdAt: "2026-03-01T00:00:00.000Z" }),
    record({ id: "c", item: "Cable", total: "", taxableValue: "", tax: "", createdAt: "2026-02-01T00:00:00.000Z" }),
  ];

  const names = (sorted: { item: string }[]) => sorted.map((r) => r.item);

  it("puts the newest first by default", () => {
    expect(names(sortShopItems(catalogue, "newest"))).toEqual([
      "Anchor",
      "Cable",
      "Bolt",
    ]);
  });

  it("keeps catalogue order for items saved in the same millisecond", () => {
    // A bulk import stamps every row with the same instant. Ordering "newest
    // first" then has nothing to go on, and must leave them as they are rather
    // than shuffle them — a comparator that answers -1 whichever way round it
    // is asked lets the sort put them in any order it likes.
    const sameInstant = ["Bolt", "Anchor", "Cable"].map((item, i) =>
      record({ id: `id-${i}`, item, createdAt: "2026-01-01T00:00:00.000Z" })
    );

    expect(names(sortShopItems(sameInstant, "newest"))).toEqual([
      "Bolt",
      "Anchor",
      "Cable",
    ]);
  });

  it("sorts by price, leaving the unpriced ones last either way", () => {
    expect(names(sortShopItems(catalogue, "price-asc"))).toEqual([
      "Bolt",
      "Anchor",
      "Cable",
    ]);
    expect(names(sortShopItems(catalogue, "price-desc"))).toEqual([
      "Anchor",
      "Bolt",
      "Cable",
    ]);
  });

  it("sorts by name", () => {
    expect(names(sortShopItems(catalogue, "name"))).toEqual([
      "Anchor",
      "Bolt",
      "Cable",
    ]);
  });

  it("leaves the stored catalogue alone", () => {
    sortShopItems(catalogue, "name");

    expect(names(catalogue)).toEqual(["Bolt", "Anchor", "Cable"]);
  });
});

describe("cart lines", () => {
  const items = [
    record({ id: "a", item: "Desktop" }),
    record({ id: "b", item: "Ear phone", total: "50.00", taxableValue: "50.00", tax: "0.00" }),
    record({ id: "c", item: "Hidden", showInOnlineStore: false }),
  ];

  it("multiplies each line by its quantity, keeping the unit price", () => {
    const lines = buildCartLines(items, { a: 2 });

    expect(lines).toHaveLength(1);
    expect(lines[0].unit).toEqual({ taxable: 100, tax: 18, total: 118 });
    expect(lines[0].amounts).toEqual({ taxable: 200, tax: 36, total: 236 });
  });

  it("keeps catalogue order regardless of what was added first", () => {
    const lines = buildCartLines(items, { b: 1, a: 1 });

    expect(lines.map((line) => line.record.id)).toEqual(["a", "b"]);
  });

  it("drops ids that are no longer for sale or no longer exist", () => {
    const lines = buildCartLines(items, { c: 1, gone: 3 });

    expect(lines).toEqual([]);
  });

  it("adds the lines up", () => {
    const totals = cartTotals(buildCartLines(items, { a: 2, b: 1 }));

    expect(totals).toEqual({
      items: 2,
      units: 3,
      taxable: 250,
      tax: 36,
      total: 286,
    });
  });

  it("writes a summary the buyer can send on, unit price spelled out", () => {
    const summary = orderSummary(buildCartLines(items, { a: 2 }));

    expect(summary).toBe(
      [
        "2 × Desktop @ 118.00 — 236.00",
        "Taxable value: 200.00",
        "Tax: 36.00",
        "Total: 236.00",
      ].join("\n")
    );
  });
});
