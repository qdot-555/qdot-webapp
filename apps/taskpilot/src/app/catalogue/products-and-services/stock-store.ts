"use client";

/**
 * What is on hand, kept as the movements that got it there rather than as a
 * number somebody typed.
 *
 * A bare quantity field cannot answer the only questions that matter when the
 * shelf and the screen disagree — when did it change, which way, and why. So
 * every Stock In and Stock Out is written down and the level is the sum of them.
 * Nothing here invents a figure: an item nobody has counted has no stock level
 * at all, and says so, instead of reading as "0" and looking sold out.
 */

import { createListStore } from "@/lib/marketplace/local-list-store";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

/** One counted change to what is on hand. */
export interface StockMovement {
  id: string;
  /** The item it moved, by record id. */
  itemId: string;
  kind: "in" | "out";
  /** Kept as typed, like every other figure in this catalogue. */
  quantity: string;
  /** Why it moved — a purchase invoice, a breakage, a stock take. */
  note?: string;
  at: string;
}

const movements = createListStore<StockMovement>(
  "taskpilot:goods-services:stock:v1",
  "Could not save the stock movement"
);

export const useStockMovements = movements.use;
export const readStockMovements = movements.read;
export const writeStockMovements = movements.write;

/** A movement's quantity as a number, or 0 for anything unreadable. */
function amount(row: StockMovement): number {
  const value = Number(row.quantity);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Net stock per item id: everything in, less everything out.
 *
 * Items with no movements are absent from the map rather than present as 0 —
 * that is the difference between "none left" and "never counted".
 */
export function stockLevels(rows: StockMovement[]): Map<string, number> {
  const levels = new Map<string, number>();
  for (const row of rows) {
    const previous = levels.get(row.itemId) ?? 0;
    levels.set(
      row.itemId,
      row.kind === "in" ? previous + amount(row) : previous - amount(row)
    );
  }
  return levels;
}

/** What is on hand for one item, or null when it has never been counted. */
export function stockOf(rows: StockMovement[], itemId: string): number | null {
  return stockLevels(rows).get(itemId) ?? null;
}

/** This item's movements, newest first, for the history in the dialog. */
export function movementsFor(
  rows: StockMovement[],
  itemId: string
): StockMovement[] {
  return rows
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * A service is done, not stocked: there is no shelf it comes off, so counting
 * one would be a number that could never be checked against anything.
 */
export function tracksStock(record: GoodsServiceRecord): boolean {
  return record.type !== "service";
}

export type StockStatus = "untracked" | "out" | "low" | "in";

/**
 * How a level reads on a card or a row. "Low" needs the seller to have set their
 * own threshold on the item — we do not guess what low means for their trade.
 */
export function stockStatus(
  level: number | null,
  lowStockAlert?: string | number
): StockStatus {
  if (level === null) return "untracked";
  if (level <= 0) return "out";
  const threshold = Number(lowStockAlert ?? "");
  if (Number.isFinite(threshold) && threshold > 0 && level <= threshold) {
    return "low";
  }
  return "in";
}

/** The words for a status, so the card, the row and the dialog agree. */
export const STOCK_LABELS: Record<StockStatus, string> = {
  untracked: "Not counted",
  out: "Out of stock",
  low: "Low stock",
  in: "In stock",
};

/**
 * Write one movement.
 *
 * Returns the movement's own id so the toast's Undo can take back *that* entry,
 * rather than whatever happens to be last by the time it is clicked. Null when
 * the browser refused the write.
 */
export function recordMovement(
  itemId: string,
  kind: "in" | "out",
  quantity: number,
  note?: string
): string | null {
  const rows = readStockMovements();
  const movement: StockMovement = {
    id: `mv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    itemId,
    kind,
    quantity: String(quantity),
    note: note?.trim() ? note.trim() : undefined,
    at: new Date().toISOString(),
  };
  return writeStockMovements([...rows, movement]) ? movement.id : null;
}

/** Undo for the toast: drop the movement that was just written. */
export function removeMovement(id: string): boolean {
  return writeStockMovements(readStockMovements().filter((row) => row.id !== id));
}

/** Housekeeping when items are deleted for good — their history goes with them. */
export function forgetStock(itemIds: string[]): boolean {
  const ids = new Set(itemIds);
  const rows = readStockMovements();
  const next = rows.filter((row) => !ids.has(row.itemId));
  return next.length === rows.length ? true : writeStockMovements(next);
}
