import { describe, expect, it } from "vitest";
import { dealGroups, underPrice } from "@/app/marketplace/shop/shop-deals";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

function record(
  id: string,
  category: string,
  total: string,
  media: GoodsServiceRecord["media"] = []
): GoodsServiceRecord {
  return {
    id,
    createdAt: "2026-01-01T00:00:00.000Z",
    item: `Item ${id}`,
    hsn: "8471",
    category,
    media,
    taxableValue: total,
    tax: "0.00",
    invoiceValue: total,
    total,
  } as GoodsServiceRecord;
}

function image(name: string) {
  return [{ id: `m-${name}`, kind: "image" as const, name, dataUrl: `https://cdn/${name}.jpg` }];
}

describe("dealGroups", () => {
  it("groups by category, cheapest item first, and leads with that price", () => {
    const groups = dealGroups([
      record("a", "Kitchen", "900.00"),
      record("b", "Kitchen", "300.00"),
      record("c", "Kitchen", "600.00"),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].category).toBe("Kitchen");
    expect(groups[0].records.map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(groups[0].from).toBe(300);
  });

  it("folds the uncategorised and the one-offs into More", () => {
    const groups = dealGroups([
      record("a", "Kitchen", "100.00"),
      record("b", "Kitchen", "200.00"),
      record("c", "Jewellery", "300.00"), // alone, so not worth a banner
      record("d", "", "400.00"),
    ]);

    expect(groups.map((g) => g.category)).toEqual(["Kitchen", "More"]);
    expect(groups[1].records.map((r) => r.id)).toEqual(["c", "d"]);
  });

  it("puts the fullest group first", () => {
    const groups = dealGroups([
      record("a", "Kitchen", "100.00"),
      record("b", "Kitchen", "100.00"),
      record("c", "Sports", "100.00"),
      record("d", "Sports", "100.00"),
      record("e", "Sports", "100.00"),
    ]);

    expect(groups.map((g) => g.category)).toEqual(["Sports", "Kitchen"]);
  });

  it("collects real pictures for the tile, and no more than four", () => {
    const groups = dealGroups([
      record("a", "Kitchen", "100.00", image("a")),
      record("b", "Kitchen", "200.00", image("b")),
      record("c", "Kitchen", "300.00", image("c")),
      record("d", "Kitchen", "400.00", image("d")),
      record("e", "Kitchen", "500.00", image("e")),
      record("f", "Kitchen", "600.00"),
    ]);

    expect(groups[0].images).toEqual([
      "https://cdn/a.jpg",
      "https://cdn/b.jpg",
      "https://cdn/c.jpg",
      "https://cdn/d.jpg",
    ]);
  });

  it("says nothing rather than zero when a group has no priced item", () => {
    const blank = { taxableValue: "", tax: "", invoiceValue: "", total: "" };
    const groups = dealGroups([
      { ...record("a", "Kitchen", ""), ...blank } as GoodsServiceRecord,
      { ...record("b", "Kitchen", ""), ...blank } as GoodsServiceRecord,
    ]);

    expect(groups[0].from).toBeNull();
  });

  it("has nothing to show for an empty catalogue", () => {
    expect(dealGroups([])).toEqual([]);
  });
});

describe("underPrice", () => {
  it("rounds up to the nearest price a shop would print", () => {
    expect(underPrice(120)).toBe(199);
    expect(underPrice(199)).toBe(199);
    expect(underPrice(461)).toBe(499);
    expect(underPrice(1200)).toBe(1499);
  });

  it("goes to the next round thousand above the fixed steps", () => {
    expect(underPrice(12_400)).toBe(13_000);
    expect(underPrice(10_000)).toBe(10_000);
  });
});
