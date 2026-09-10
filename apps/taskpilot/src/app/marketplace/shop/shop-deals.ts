/**
 * What the storefront puts above the grid.
 *
 * Big shops open on banners — "Under ₹499, Jeans" — so a buyer lands on a
 * starting point instead of a wall of products. There is no merchandising team
 * here and no browsing history, so every banner is worked out from the
 * catalogue itself: a category, what the cheapest thing in it costs, and the
 * pictures of the items it holds. Nothing is invented, which also means a shop
 * with three items shows three real tiles rather than empty artwork.
 */

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import { unitAmounts } from "./cart-math";

export interface DealGroup {
  /** Category name, or "More" for items the seller left uncategorised. */
  category: string;
  /** Items in it, cheapest first, so the tile can show a price to open with. */
  records: GoodsServiceRecord[];
  /** Cheapest unit price in the group; null when nothing in it is priced. */
  from: number | null;
  /** Cover images, in order, for the collage on the tile. */
  images: string[];
}

/** Categories with fewer than this many items are folded into "More". */
const MIN_GROUP = 2;

/** How many pictures a tile can use. */
const COLLAGE = 4;

function categoryOf(record: GoodsServiceRecord): string {
  return (record.category ?? "").trim();
}

/** First still image on an item, if it has one — videos make poor artwork. */
function coverImage(record: GoodsServiceRecord): string | null {
  const image = mediaOf(record).find((m) => m.kind === "image");
  return image ? image.dataUrl : null;
}

/**
 * The catalogue grouped into banner-sized piles, biggest first.
 *
 * Uncategorised items, and categories too small to be worth a tile of their own,
 * end up together in "More" — a banner promising one product is a let-down.
 */
export function dealGroups(records: GoodsServiceRecord[]): DealGroup[] {
  const byCategory = new Map<string, GoodsServiceRecord[]>();
  const leftovers: GoodsServiceRecord[] = [];

  for (const record of records) {
    const category = categoryOf(record);
    if (!category) {
      leftovers.push(record);
      continue;
    }
    const bucket = byCategory.get(category);
    if (bucket) bucket.push(record);
    else byCategory.set(category, [record]);
  }

  for (const [category, bucket] of byCategory) {
    if (bucket.length < MIN_GROUP) {
      leftovers.push(...bucket);
      byCategory.delete(category);
    }
  }

  const groups = [...byCategory.entries()].map(([category, bucket]) =>
    toGroup(category, bucket)
  );
  if (leftovers.length > 0) groups.push(toGroup("More", leftovers));

  return groups.sort((a, b) => {
    // Fullest first, and among equals the one with a price to advertise.
    if (b.records.length !== a.records.length) {
      return b.records.length - a.records.length;
    }
    if ((a.from === null) !== (b.from === null)) return a.from === null ? 1 : -1;
    return a.category.localeCompare(b.category);
  });
}

function toGroup(category: string, bucket: GoodsServiceRecord[]): DealGroup {
  const priced = bucket
    .map((record) => ({ record, price: unitAmounts(record)?.total }))
    .sort((a, b) => {
      if (a.price === undefined) return b.price === undefined ? 0 : 1;
      if (b.price === undefined) return -1;
      return a.price - b.price;
    });

  const records = priced.map((p) => p.record);
  const images: string[] = [];
  for (const record of records) {
    const image = coverImage(record);
    if (image) images.push(image);
    if (images.length === COLLAGE) break;
  }

  return {
    category,
    records,
    from: priced[0]?.price ?? null,
    images,
  };
}

/**
 * The rounded-up price a banner leads with: "Under ₹499" reads better than
 * "From ₹461", and is true as long as it is rounded the generous way.
 */
export function underPrice(from: number): number {
  const steps = [199, 299, 399, 499, 799, 999, 1499, 1999, 2999, 4999, 9999];
  const step = steps.find((s) => from <= s);
  if (step) return step;
  // Above the fixed steps, up to the next round thousand.
  return Math.ceil(from / 1000) * 1000;
}
