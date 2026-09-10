/**
 * What to show under a product a buyer is looking at.
 *
 * Nothing here knows anything about a buyer — there is no browsing history to
 * learn from — so the ordering is a plain "closest thing to this one first":
 * same category and kind, then same category, then same kind, then whatever is
 * left, and inside each of those the nearest price.
 */

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { isBuyable, unitAmounts } from "./cart-math";

/** How many the strip shows before it stops. */
const RECOMMENDATION_LIMIT = 8;

function categoryKey(record: GoodsServiceRecord): string {
  return (record.category ?? "").trim().toLowerCase();
}

function typeKey(record: GoodsServiceRecord): string {
  return record.type === "service" ? "service" : "product";
}

/** Higher is closer to the item being viewed. */
function affinity(candidate: GoodsServiceRecord, current: GoodsServiceRecord) {
  const category = categoryKey(current);
  let score = 0;
  // An empty category is not something two items have in common.
  if (category && categoryKey(candidate) === category) score += 2;
  if (typeKey(candidate) === typeKey(current)) score += 1;
  return score;
}

/**
 * Items to suggest beneath `current`, best first.
 *
 * Only what a buyer could actually buy, never the item they are already on, and
 * capped so the strip stays a strip.
 */
export function recommendedItems(
  all: GoodsServiceRecord[],
  current: GoodsServiceRecord,
  limit: number = RECOMMENDATION_LIMIT
): GoodsServiceRecord[] {
  if (limit <= 0) return [];
  const currentPrice = unitAmounts(current)?.total;

  return all
    .filter((record) => record.id !== current.id && isBuyable(record))
    .map((record) => ({
      record,
      score: affinity(record, current),
      price: unitAmounts(record)?.total,
    }))
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;

      // Nearest price next, so a suggestion is in the buyer's range. An unpriced
      // item has no distance to measure and goes last within its group.
      if (currentPrice !== undefined) {
        const left = a.price === undefined ? Infinity : Math.abs(a.price - currentPrice);
        const right = b.price === undefined ? Infinity : Math.abs(b.price - currentPrice);
        if (left !== right) return left - right;
      } else if ((a.price === undefined) !== (b.price === undefined)) {
        return a.price === undefined ? 1 : -1;
      }

      // Alphabetical last, so the strip is stable rather than in storage order.
      return a.record.item.localeCompare(b.record.item, undefined, {
        sensitivity: "base",
      });
    })
    .slice(0, limit)
    .map((entry) => entry.record);
}

/**
 * Items to suggest beside a cart, best first.
 *
 * A cart is several items rather than one, so "closest to this" becomes "closest
 * to any of these": an item scores for every cart line it shares a category or a
 * kind with. Anything already in the cart is left out — suggesting what the buyer
 * has just added is the one thing a strip like this must not do.
 */
export function cartRecommendations(
  all: GoodsServiceRecord[],
  inCart: GoodsServiceRecord[],
  limit: number = RECOMMENDATION_LIMIT
): GoodsServiceRecord[] {
  if (limit <= 0 || inCart.length === 0) return [];
  const chosen = new Set(inCart.map((record) => record.id));

  const prices = inCart
    .map((record) => unitAmounts(record)?.total)
    .filter((price): price is number => price !== undefined);
  // Compared against the average of the cart, so a suggestion sits in the range
  // the buyer has been shopping in rather than beside one arbitrary line.
  const average = prices.length
    ? prices.reduce((sum, price) => sum + price, 0) / prices.length
    : undefined;

  return all
    .filter((record) => !chosen.has(record.id) && isBuyable(record))
    .map((record) => ({
      record,
      score: inCart.reduce((sum, line) => sum + affinity(record, line), 0),
      price: unitAmounts(record)?.total,
    }))
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      if (average !== undefined) {
        const left = a.price === undefined ? Infinity : Math.abs(a.price - average);
        const right = b.price === undefined ? Infinity : Math.abs(b.price - average);
        if (left !== right) return left - right;
      }
      return a.record.item.localeCompare(b.record.item, undefined, {
        sensitivity: "base",
      });
    })
    .slice(0, limit)
    .map((entry) => entry.record);
}

/** The shareable address of one item. */
export function productHref(id: string): string {
  return `/marketplace/shop/${encodeURIComponent(id)}`;
}

/**
 * The id back out of the address, for the page that `productHref` points at.
 *
 * A shared link is the one address a stranger can mangle — truncated in a chat
 * app, or pasted with a stray "%" in it. `decodeURIComponent` throws on those,
 * which would turn a typo into an error page, so a segment that will not decode
 * is used as it stands and simply matches nothing.
 */
export function itemIdFromParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    return param;
  }
}
