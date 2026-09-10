/**
 * Ratings buyers wrote themselves.
 *
 * Every star in this shop was put there by someone who ordered the item — a
 * rating can only be written from an order, and it is written against that order,
 * so the same buyer cannot stack five of them on one item. Nothing here is
 * seeded, sampled or averaged out of thin air: an item with no ratings shows no
 * stars at all, which is why `ratingSummary()` returns null rather than zero.
 *
 * That is the whole reason this module is separate from the catalogue. The
 * seller's record has no rating field and never will — a rating is not the
 * seller's to set.
 *
 * Pure, so the card, the product page, the order and the tests all agree.
 */

export const MIN_STARS = 1;
export const MAX_STARS = 5;

/** One buyer's verdict on one item, from one order. */
export interface Rating {
  /** The catalogue item rated. */
  itemId: string;
  /** The order it was bought on — what earns the right to rate it. */
  orderId: string;
  stars: number;
  /** What they wrote, if they wrote anything. Stars alone are a rating. */
  review: string;
  at: string;
}

export function isStars(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_STARS &&
    value <= MAX_STARS
  );
}

/** Every rating of one item, newest first. */
export function ratingsFor(ratings: Rating[], itemId: string): Rating[] {
  return ratings
    .filter((rating) => rating.itemId === itemId)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** The one this buyer wrote for this item on this order, if they have. */
export function ratingFor(
  ratings: Rating[],
  itemId: string,
  orderId: string
): Rating | undefined {
  return ratings.find(
    (rating) => rating.itemId === itemId && rating.orderId === orderId
  );
}

export interface RatingSummary {
  count: number;
  /** The mean, to one decimal place, the way a shop prints it. */
  average: number;
}

/**
 * What an item's ratings come to — or null when there are none.
 *
 * Null rather than `{ count: 0, average: 0 }` on purpose: the caller has to
 * decide what to draw for an unrated item, and the honest answer is nothing. A
 * zero would print as no stars, which reads as a bad review of something nobody
 * has reviewed.
 */
export function ratingSummary(
  ratings: Rating[],
  itemId: string
): RatingSummary | null {
  const mine = ratings.filter((rating) => rating.itemId === itemId);
  if (mine.length === 0) return null;
  const total = mine.reduce((sum, rating) => sum + rating.stars, 0);
  return {
    count: mine.length,
    average: Math.round((total / mine.length) * 10) / 10,
  };
}

/** "4.3 out of 5", for a screen reader that cannot see the stars. */
export function starsLabel(average: number): string {
  return `${average.toFixed(1)} out of ${MAX_STARS}`;
}

/**
 * How many of each score, five stars first — the bars a shop draws beside an
 * average. Entries with no ratings are kept, since an empty bar is part of the
 * picture.
 */
export function distribution(
  ratings: Rating[],
  itemId: string
): { stars: number; count: number }[] {
  const mine = ratings.filter((rating) => rating.itemId === itemId);
  return Array.from({ length: MAX_STARS }, (_, index) => {
    const stars = MAX_STARS - index;
    return { stars, count: mine.filter((rating) => rating.stars === stars).length };
  });
}

/**
 * Put a rating in, replacing the buyer's own earlier one for the same item on the
 * same order.
 *
 * Changing your mind is allowed — leaving two ratings of one purchase is not,
 * because that is how an average stops meaning anything.
 */
export function upsertRating(ratings: Rating[], rating: Rating): Rating[] {
  const rest = ratings.filter(
    (row) => !(row.itemId === rating.itemId && row.orderId === rating.orderId)
  );
  return [rating, ...rest];
}

/** A stored rating, or null for anything that is not one. */
export function parseRating(raw: unknown): Rating | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const itemId = typeof row.itemId === "string" ? row.itemId : "";
  const orderId = typeof row.orderId === "string" ? row.orderId : "";
  if (!itemId || !orderId || !isStars(row.stars)) return null;
  return {
    itemId,
    orderId,
    stars: row.stars as number,
    review: typeof row.review === "string" ? row.review : "",
    at: typeof row.at === "string" ? row.at : new Date(0).toISOString(),
  };
}
