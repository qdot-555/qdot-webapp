"use client";

/**
 * The ratings buyers have written, kept where they were written.
 *
 * On the device, beside the cart and the orders, because that is where the rest
 * of this storefront lives — an order is the buyer's own copy, and a rating is
 * written against an order. When the shop moves to real tables, ratings move with
 * the orders, and this module is the one place that has to change.
 *
 * What it does not do is invent any. A rating gets in here one way: a buyer with
 * an order for that item wrote it.
 */

import { createListStore } from "@/lib/marketplace/local-list-store";
import { parseRating, upsertRating, type Rating } from "./ratings";

const store = createListStore<Rating>(
  "taskpilot:marketplace:ratings:v1",
  "Could not save your rating"
);

/**
 * Anything hand-edited or written by an older version is dropped on read.
 *
 * The result is cached against the snapshot it came from, so a component reading
 * ratings gets the same array back until storage actually changes — a fresh array
 * every render would defeat every `useMemo` downstream of it.
 */
let lastRows: Rating[] | null = null;
let lastClean: Rating[] = [];

function clean(rows: Rating[]): Rating[] {
  if (rows !== lastRows) {
    lastRows = rows;
    lastClean = rows
      .map((row) => parseRating(row))
      .filter((row): row is Rating => row !== null);
  }
  return lastClean;
}

export function useRatings(): Rating[] {
  return clean(store.use());
}

export function readRatings(): Rating[] {
  return clean(store.read());
}

/**
 * Save a rating, replacing this buyer's earlier one for the same item on the same
 * order. The timestamp is set here rather than by the caller, so it is the time it
 * was actually written.
 */
export function saveRating(
  rating: Omit<Rating, "at"> & { at?: string }
): boolean {
  const row: Rating = { ...rating, at: rating.at ?? new Date().toISOString() };
  return store.write(upsertRating(readRatings(), row));
}

/** Take a rating back, which a buyer is entitled to do. */
export function removeRating(itemId: string, orderId: string): boolean {
  return store.write(
    readRatings().filter(
      (row) => !(row.itemId === itemId && row.orderId === orderId)
    )
  );
}
