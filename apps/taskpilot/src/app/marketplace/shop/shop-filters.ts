/**
 * Narrowing the grid down, the way a shop's left-hand rail narrows it down.
 *
 * Every facet here is worked out from the seller's own catalogue: the categories
 * they typed, the prices they set, the discounts they gave. There is no stock
 * count, no seller rating and no delivery speed on a record, so there are no
 * filters for those — a checkbox that cannot honestly change the result is worse
 * than no checkbox.
 *
 * Pure, so the rail, the grid, the result count and the tests all narrow the
 * same way.
 */

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { invoiceDiscount, unitAmounts } from "./cart-math";

export type TypeFilter = "all" | "product" | "service";

export interface ShopFilters {
  /** Free text, matched against name, category, HSN and barcode. */
  query: string;
  type: TypeFilter;
  /** Categories ticked in the rail; empty means every category. */
  categories: string[];
  /** Inclusive rupee bounds; null for "no limit at this end". */
  min: number | null;
  max: number | null;
  /** Only items the seller discounted. */
  dealsOnly: boolean;
}

export const EMPTY_FILTERS: ShopFilters = {
  query: "",
  type: "all",
  categories: [],
  min: null,
  max: null,
  dealsOnly: false,
};

/** Items the seller left uncategorised are still findable, under this name. */
export const UNCATEGORISED = "Uncategorised";

export function categoryOf(record: GoodsServiceRecord): string {
  return (record.category ?? "").trim() || UNCATEGORISED;
}

export function typeOf(record: GoodsServiceRecord): "product" | "service" {
  return record.type === "service" ? "service" : "product";
}

export function priceOf(record: GoodsServiceRecord): number | null {
  return unitAmounts(record)?.total ?? null;
}

/**
 * Whether the seller set a discount against the item.
 *
 * Read off the discount they entered rather than off any difference between two
 * prices — there is only one price on a record, and the discount comes off the
 * invoice the seller raises. So this box finds the items they said they would
 * discount, which is the honest answer to "show me the discounted ones".
 */
export function hasDeal(record: GoodsServiceRecord): boolean {
  return invoiceDiscount(record) !== null;
}

/**
 * The cheapest and dearest thing in the shop, for the ends of the price slider.
 * Null when nothing is priced, in which case there is no range to offer.
 */
export function priceBounds(
  records: GoodsServiceRecord[]
): { min: number; max: number } | null {
  const prices = records
    .map(priceOf)
    .filter((price): price is number => price !== null);
  if (prices.length === 0) return null;
  // Whole rupees: a slider that stops on ₹1,283.51 is harder to use than one
  // that stops on ₹1,283, and the filter is inclusive either way.
  return {
    min: Math.floor(Math.min(...prices)),
    max: Math.ceil(Math.max(...prices)),
  };
}

/** Name, category, HSN or barcode — whatever a buyer is likely to type. */
function matchesQuery(record: GoodsServiceRecord, needle: string): boolean {
  return [record.item, record.category, record.hsn, record.barcode].some(
    (value) => (value ?? "").toLowerCase().includes(needle)
  );
}

interface Only {
  /** A facet to leave out, so its own options can be counted. */
  except?: keyof ShopFilters;
}

function keep(
  record: GoodsServiceRecord,
  filters: ShopFilters,
  { except }: Only = {}
): boolean {
  const needle = filters.query.trim().toLowerCase();
  if (except !== "query" && needle && !matchesQuery(record, needle)) return false;
  if (except !== "type" && filters.type !== "all" && typeOf(record) !== filters.type) {
    return false;
  }
  if (
    except !== "categories" &&
    filters.categories.length > 0 &&
    !filters.categories.includes(categoryOf(record))
  ) {
    return false;
  }
  if (except !== "dealsOnly" && filters.dealsOnly && !hasDeal(record)) return false;

  if (except !== "min" && except !== "max") {
    const price = priceOf(record);
    if (filters.min !== null || filters.max !== null) {
      // Nothing to compare against: an unpriced item cannot be said to fall
      // inside a price range, so it is left out once one is set.
      if (price === null) return false;
      if (filters.min !== null && price < filters.min) return false;
      if (filters.max !== null && price > filters.max) return false;
    }
  }

  return true;
}

/** Everything still standing after the rail and the search box. */
export function applyFilters(
  records: GoodsServiceRecord[],
  filters: ShopFilters
): GoodsServiceRecord[] {
  return records.filter((record) => keep(record, filters));
}

export interface Facet {
  value: string;
  /** How many items would be in the grid with this option ticked. */
  count: number;
  checked: boolean;
}

/**
 * Category options for the rail, fullest first.
 *
 * Counted against every other filter but not against the category choice
 * itself, so a ticked category still shows its own size and the ones beside it
 * still say what ticking them would add — the same way a shop's rail behaves.
 */
export function categoryFacets(
  records: GoodsServiceRecord[],
  filters: ShopFilters
): Facet[] {
  const counts = new Map<string, number>();
  for (const record of records) {
    if (!keep(record, filters, { except: "categories" })) continue;
    const category = categoryOf(record);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([value, count]) => ({
      value,
      count,
      checked: filters.categories.includes(value),
    }))
    .sort((a, b) => {
      // Uncategorised last: it is a leftover pile, not a department.
      if ((a.value === UNCATEGORISED) !== (b.value === UNCATEGORISED)) {
        return a.value === UNCATEGORISED ? 1 : -1;
      }
      if (b.count !== a.count) return b.count - a.count;
      return a.value.localeCompare(b.value);
    });
}

/** How many items each type would leave, for the two type options. */
export function typeCounts(
  records: GoodsServiceRecord[],
  filters: ShopFilters
): Record<"all" | "product" | "service", number> {
  let product = 0;
  let service = 0;
  for (const record of records) {
    if (!keep(record, filters, { except: "type" })) continue;
    if (typeOf(record) === "service") service += 1;
    else product += 1;
  }
  return { all: product + service, product, service };
}

/** How many items are discounted, for the deals checkbox. */
export function dealCount(
  records: GoodsServiceRecord[],
  filters: ShopFilters
): number {
  return records.filter(
    (record) => keep(record, filters, { except: "dealsOnly" }) && hasDeal(record)
  ).length;
}

/** Ticked boxes and typed limits, for the "Clear all (3)" badge. */
export function activeFilterCount(filters: ShopFilters): number {
  return (
    filters.categories.length +
    (filters.type === "all" ? 0 : 1) +
    (filters.min !== null ? 1 : 0) +
    (filters.max !== null ? 1 : 0) +
    (filters.dealsOnly ? 1 : 0)
  );
}

/** Whether anything at all has been narrowed, search box included. */
export function isFiltered(filters: ShopFilters): boolean {
  return activeFilterCount(filters) > 0 || filters.query.trim().length > 0;
}

/** Add or remove one category, for a checkbox in the rail. */
export function toggleCategory(filters: ShopFilters, category: string): ShopFilters {
  const checked = filters.categories.includes(category);
  return {
    ...filters,
    categories: checked
      ? filters.categories.filter((value) => value !== category)
      : [...filters.categories, category],
  };
}

/**
 * A rupee amount as typed into a price box: blank means "no limit", and junk is
 * treated as blank rather than as zero.
 */
export function parseBound(value: string): number | null {
  // "₹1,200" and "1200" are the same limit to a buyer, so the symbol and the
  // grouping come off before the number is read.
  const digits = value.replace(/[^0-9.]/g, "").trim();
  // Nothing numeric in the box. Reading that as zero would set a limit of ₹0 and
  // empty the grid, which is not what a buyer typing rubbish meant.
  if (!digits) return null;
  const parsed = Number(digits);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
