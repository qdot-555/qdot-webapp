"use client";

import { useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { unitLabel } from "@/lib/units";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import {
  movementsFor,
  recordMovement,
  removeMovement,
  stockOf,
  useStockMovements,
} from "./stock-store";

interface StockDialogProps {
  /** The item being counted. The caller mounts this only while one is chosen. */
  record: GoodsServiceRecord;
  kind: "in" | "out";
  onOpenChange: (open: boolean) => void;
}

/** A whole number or up to two decimals — some things are sold by weight. */
const QUANTITY = /^[0-9]+(\.[0-9]{1,2})?$/;

/** "9 Sept, 3:40 pm" — enough to tell two entries apart, no more. */
function when(at: string): string {
  return new Date(at).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Stock In and Stock Out: the same form either way, because both are the same
 * act — writing down a counted change and why it happened.
 *
 * It shows what is on hand now and what this entry will leave, so the seller is
 * agreeing to a figure rather than doing the arithmetic in their head. Taking out
 * more than there is gets refused: the shelf cannot go below empty, and pretending
 * it can would hide whichever count was wrong.
 *
 * The last few movements are listed underneath. A stock figure nobody can explain
 * is a figure nobody trusts.
 */
export default function StockDialog({
  record,
  kind,
  onOpenChange,
}: StockDialogProps) {
  const movements = useStockMovements();
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");

  const level = stockOf(movements, record.id);
  const onHand = level ?? 0;
  const history = useMemo(
    () => movementsFor(movements, record.id).slice(0, 5),
    [movements, record.id]
  );

  const unit = record.primaryUnit?.trim();
  const unitName = unit ? (unitLabel(unit) ?? unit) : "";
  const typed = Number(quantity);
  const valid = QUANTITY.test(quantity.trim()) && typed > 0;
  const after = kind === "in" ? onHand + typed : onHand - typed;
  const tooMuch = kind === "out" && valid && typed > onHand;

  const isIn = kind === "in";
  const title = isIn ? "Stock In" : "Stock Out";
  const Icon = isIn ? ArrowDownToLine : ArrowUpFromLine;

  function save() {
    if (!valid) {
      toast.error("Enter a quantity greater than zero");
      return;
    }
    if (tooMuch) {
      toast.error(
        `Only ${onHand} ${unitName || "on hand"} — you cannot take out ${typed}`
      );
      return;
    }

    const before = readableLevel(level);
    const id = recordMovement(record.id, kind, typed, note);
    if (!id) return;

    onOpenChange(false);
    toast.success(
      `${title}: ${typed} ${unitName || "units"} of ${record.item} — ${before} → ${after}`,
      // Undo takes back this entry by id, not whatever is last by the time it
      // is clicked — another count may have been written in between.
      { action: { label: "Undo", onClick: () => removeMovement(id) } }
    );
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span
              className={`grid h-8 w-8 place-items-center rounded-lg ${
                isIn
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            {title}
          </DialogTitle>
          <DialogDescription>
            {isIn
              ? `Add to what is on hand of “${record.item}”.`
              : `Take from what is on hand of “${record.item}”.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Now, and what this entry leaves. */}
          <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/40 px-3.5 py-2.5">
            <div>
              <p className="text-xs text-muted-foreground">On hand</p>
              <p className="font-display text-lg font-bold tabular-nums">
                {readableLevel(level)}
                {unit && level !== null && (
                  <span className="ml-1 text-xs font-medium text-muted-foreground">
                    {unit}
                  </span>
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">After this entry</p>
              <p
                className={`font-display text-lg font-bold tabular-nums ${
                  tooMuch ? "text-destructive" : ""
                }`}
              >
                {valid ? after : "—"}
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="stock-quantity"
              className="mb-1.5 block text-xs font-semibold text-muted-foreground"
            >
              Quantity{unitName ? ` (${unitName})` : ""}
            </label>
            <Input
              id="stock-quantity"
              autoFocus
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputMode="decimal"
              placeholder="10"
              aria-invalid={tooMuch || undefined}
            />
            {tooMuch && (
              <p className="mt-1.5 text-xs text-destructive">
                There are only {onHand} on hand.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="stock-note"
              className="mb-1.5 block text-xs font-semibold text-muted-foreground"
            >
              Reason <span className="font-normal">(optional)</span>
            </label>
            <Textarea
              id="stock-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={140}
              placeholder={
                isIn ? "Purchase invoice 104" : "Damaged in transit"
              }
            />
          </div>

          {history.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                Recent movements
              </p>
              <ul className="divide-y overflow-hidden rounded-lg border text-sm">
                {history.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-baseline justify-between gap-3 px-3 py-2"
                  >
                    <span className="min-w-0">
                      <span
                        className={`font-semibold tabular-nums ${
                          row.kind === "in"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {row.kind === "in" ? "+" : "−"}
                        {row.quantity}
                      </span>
                      {row.note && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {row.note}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {when(row.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid || tooMuch} className="gap-1.5">
            <Icon className="h-4 w-4" aria-hidden />
            {title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Not counted" rather than 0 for an item nobody has counted yet. */
function readableLevel(level: number | null): string {
  return level === null ? "Not counted" : String(level);
}
