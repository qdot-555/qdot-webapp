import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  applyFilters,
  categoryFacets,
  dealCount,
  EMPTY_FILTERS,
  isFiltered,
  parseBound,
  priceBounds,
  toggleCategory,
  typeCounts,
  UNCATEGORISED,
  type ShopFilters,
} from "@/app/marketplace/shop/shop-filters";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

function record(over: Partial<GoodsServiceRecord> = {}): GoodsServiceRecord {
  return {
    id: "id-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    type: "product",
    item: "Desktop",
    hsn: "8471",
    category: "Computers",
    media: [],
    taxableValue: "100.00",
    tax: "18.00",
    invoiceValue: "118.00",
    total: "118.00",
    ...over,
  } as GoodsServiceRecord;
}

/** A small shop with two departments, a service and one thing on offer. */
const catalogue = [
  record({ id: "a", item: "Desktop", category: "Computers", total: "50000.00" }),
  record({ id: "b", item: "Keyboard", category: "Computers", total: "1200.00" }),
  record({
    id: "c",
    item: "Office chair",
    category: "Furniture",
    total: "8000.00",
    discount: "20",
    discountMode: "percentage",
  }),
  record({
    id: "d",
    item: "Installation",
    category: "",
    type: "service",
    total: "500.00",
  }),
];

const filters = (over: Partial<ShopFilters> = {}): ShopFilters => ({
  ...EMPTY_FILTERS,
  ...over,
});

const ids = (records: GoodsServiceRecord[]) => records.map((r) => r.id);

describe("applyFilters", () => {
  it("keeps everything when nothing is asked for", () => {
    expect(ids(applyFilters(catalogue, EMPTY_FILTERS))).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("matches a search against the name, the category, the HSN and the barcode", () => {
    expect(ids(applyFilters(catalogue, filters({ query: "chair" })))).toEqual(["c"]);
    expect(ids(applyFilters(catalogue, filters({ query: "furniture" })))).toEqual([
      "c",
    ]);
    expect(ids(applyFilters(catalogue, filters({ query: "8471" })))).toHaveLength(4);
    expect(
      ids(
        applyFilters(
          [record({ id: "z", barcode: "SKU-9911" })],
          filters({ query: "9911" })
        )
      )
    ).toEqual(["z"]);
  });

  it("ignores case and surrounding space in what was typed", () => {
    expect(ids(applyFilters(catalogue, filters({ query: "  DESKtop " })))).toEqual([
      "a",
    ]);
  });

  it("separates services from products", () => {
    expect(ids(applyFilters(catalogue, filters({ type: "service" })))).toEqual(["d"]);
    expect(ids(applyFilters(catalogue, filters({ type: "product" })))).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("treats a record saved before the type existed as a product", () => {
    const legacy = [record({ id: "old", type: undefined })];

    expect(ids(applyFilters(legacy, filters({ type: "product" })))).toEqual(["old"]);
    expect(applyFilters(legacy, filters({ type: "service" }))).toEqual([]);
  });

  it("takes any of the ticked categories, not all of them", () => {
    expect(
      ids(applyFilters(catalogue, filters({ categories: ["Computers", "Furniture"] })))
    ).toEqual(["a", "b", "c"]);
  });

  it("finds what the seller filed nowhere under its own heading", () => {
    expect(
      ids(applyFilters(catalogue, filters({ categories: [UNCATEGORISED] })))
    ).toEqual(["d"]);
  });

  it("holds both ends of a price range, inclusively", () => {
    expect(ids(applyFilters(catalogue, filters({ min: 500, max: 8000 })))).toEqual([
      "b",
      "c",
      "d",
    ]);
    expect(ids(applyFilters(catalogue, filters({ min: 8000 })))).toEqual(["a", "c"]);
    expect(ids(applyFilters(catalogue, filters({ max: 500 })))).toEqual(["d"]);
  });

  it("leaves an unpriced item out once a price range is set, and in until then", () => {
    const withUnpriced = [
      ...catalogue,
      record({ id: "e", item: "Custom job", total: "", taxableValue: "", tax: "" }),
    ];

    // Nothing to compare against: it cannot be said to fall inside a range.
    expect(ids(applyFilters(withUnpriced, filters({ min: 1 })))).not.toContain("e");
    expect(ids(applyFilters(withUnpriced, EMPTY_FILTERS))).toContain("e");
  });

  it("narrows to what the seller discounted", () => {
    expect(ids(applyFilters(catalogue, filters({ dealsOnly: true })))).toEqual(["c"]);
  });

  it("applies every filter at once", () => {
    expect(
      ids(
        applyFilters(
          catalogue,
          filters({ query: "o", type: "product", max: 10000, dealsOnly: true })
        )
      )
    ).toEqual(["c"]);
  });
});

describe("the counts beside each option", () => {
  it("counts a category against the other filters but not against its own group", () => {
    // With Computers ticked, the rail still says what Furniture would bring —
    // otherwise every other department would read as empty.
    const facets = categoryFacets(catalogue, filters({ categories: ["Computers"] }));

    expect(facets.map((f) => [f.value, f.count, f.checked])).toEqual([
      ["Computers", 2, true],
      ["Furniture", 1, false],
      [UNCATEGORISED, 1, false],
    ]);
  });

  it("puts the fullest department first and the uncategorised pile last", () => {
    const facets = categoryFacets(catalogue, EMPTY_FILTERS);

    expect(facets.map((f) => f.value)).toEqual([
      "Computers",
      "Furniture",
      UNCATEGORISED,
    ]);
  });

  it("counts categories against a search, so the rail follows the results", () => {
    // Only the keyboard matches, so the departments the search emptied are not
    // offered at all rather than offered with a zero beside them.
    const facets = categoryFacets(catalogue, filters({ query: "board" }));

    expect(facets.map((f) => [f.value, f.count])).toEqual([["Computers", 1]]);
  });

  it("counts each type as if the other were not chosen", () => {
    expect(typeCounts(catalogue, filters({ type: "service" }))).toEqual({
      all: 4,
      product: 3,
      service: 1,
    });
  });

  it("counts the deals, and keeps counting them once ticked", () => {
    expect(dealCount(catalogue, EMPTY_FILTERS)).toBe(1);
    expect(dealCount(catalogue, filters({ dealsOnly: true }))).toBe(1);
    expect(dealCount(catalogue, filters({ categories: ["Computers"] }))).toBe(0);
  });
});

describe("the ends of the price range", () => {
  it("reaches the cheapest and the dearest, in whole rupees", () => {
    expect(priceBounds(catalogue)).toEqual({ min: 500, max: 50000 });
  });

  it("widens to whole rupees either side rather than cutting an item off", () => {
    const bounds = priceBounds([
      record({ id: "a", total: "10.40" }),
      record({ id: "b", total: "99.60" }),
    ]);

    expect(bounds).toEqual({ min: 10, max: 100 });
  });

  it("has no range to offer when nothing is priced", () => {
    expect(
      priceBounds([record({ total: "", taxableValue: "", tax: "" })])
    ).toBeNull();
    expect(priceBounds([])).toBeNull();
  });
});

describe("what the buyer has narrowed", () => {
  it("counts a tick per category and one for each other choice", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(
      activeFilterCount(
        filters({
          categories: ["Computers", "Furniture"],
          type: "service",
          min: 100,
          max: 900,
          dealsOnly: true,
        })
      )
    ).toBe(6);
  });

  it("leaves the search box out of the clear badge but not out of “filtered”", () => {
    // Clearing the rail should not throw away the buyer's own words, so the
    // badge counts only what the rail owns.
    expect(activeFilterCount(filters({ query: "chair" }))).toBe(0);
    expect(isFiltered(filters({ query: "chair" }))).toBe(true);
    expect(isFiltered(filters({ query: "   " }))).toBe(false);
  });
});

describe("toggleCategory", () => {
  it("adds one, then takes the same one back off", () => {
    const ticked = toggleCategory(EMPTY_FILTERS, "Computers");
    expect(ticked.categories).toEqual(["Computers"]);
    expect(toggleCategory(ticked, "Computers").categories).toEqual([]);
  });

  it("leaves the rest of the filters as they were", () => {
    const before = filters({ query: "chair", dealsOnly: true });

    expect(toggleCategory(before, "Furniture")).toEqual({
      ...before,
      categories: ["Furniture"],
    });
  });
});

describe("parseBound", () => {
  it("reads a rupee figure, however it was typed", () => {
    expect(parseBound("1200")).toBe(1200);
    expect(parseBound(" ₹1,200 ")).toBe(1200);
    expect(parseBound("99.50")).toBe(99.5);
    // No price is below zero, so a stray minus is read as the figure beside it.
    expect(parseBound("-40")).toBe(40);
  });

  it("treats an empty or nonsense box as no limit rather than as zero", () => {
    // Zero would be a limit of ₹0, which empties the grid — not what a buyer
    // who typed nothing usable was asking for.
    expect(parseBound("")).toBeNull();
    expect(parseBound("   ")).toBeNull();
    expect(parseBound("abc")).toBeNull();
    expect(parseBound("₹")).toBeNull();
  });
});
