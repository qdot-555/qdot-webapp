"use client";

import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import {
  STOCK_LABELS,
  stockOf,
  stockStatus,
  tracksStock,
  useStockMovements,
} from "./stock-store";

/** Colour by meaning, not by decoration: red is a shelf a buyer cannot buy from. */
const TONE: Record<string, string> = {
  in: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  low: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  out: "border-destructive/30 bg-destructive/10 text-destructive",
  untracked: "border-dashed text-muted-foreground",
};

/**
 * What is on hand, in one chip — the same words and colours on the card and in
 * the table.
 *
 * An item nobody has counted reads "Not counted", not "0": the seller has said
 * nothing about this shelf, and putting a zero on it would be us saying something
 * for them. A service has no shelf at all, so it gets nothing.
 */
export default function StockBadge({
  record,
  className,
}: {
  record: GoodsServiceRecord;
  className?: string;
}) {
  const movements = useStockMovements();

  if (!tracksStock(record)) return null;

  const level = stockOf(movements, record.id);
  const status = stockStatus(level, record.lowStockAlert);
  const unit = record.primaryUnit?.trim();

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide uppercase ${TONE[status]} ${className ?? ""}`}
    >
      {STOCK_LABELS[status]}
      {level !== null && level > 0 && (
        <span className="tabular-nums">
          · {level}
          {unit ? ` ${unit}` : ""}
        </span>
      )}
    </span>
  );
}
