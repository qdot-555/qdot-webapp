"use client";

import { useState } from "react";
import { AlertTriangle, XCircle } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCurrency } from "@/lib/format-currency";
import { cn } from "@/lib/utils";
import { CANCEL_REASONS, type Order } from "../../orders";
import { cancelOrder } from "../../orders-store";
import { cancelSavedOrder } from "../../order-sync";

/**
 * Calling an order off.
 *
 * Behind a confirmation, because it cannot be undone from here — and asked with
 * the amount in view, so it is clear which order is being cancelled. The reason is
 * optional: it goes to the seller if given, and refusing to give one is not a
 * reason to keep the order.
 *
 * The order is marked cancelled rather than deleted. The buyer's copy of what they
 * agreed to stays readable, which is the whole point of keeping orders.
 */
export default function CancelOrder({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [working, setWorking] = useState(false);

  /** "Some other reason" is only worth sending as whatever they typed. */
  const other = reason === "Some other reason";
  const finalReason = other ? note.trim() : reason;

  function confirm() {
    setWorking(true);
    if (!cancelOrder(order.id, finalReason)) {
      setWorking(false);
      toast.error("Could not cancel the order");
      return;
    }
    void cancelSavedOrder(order.id, finalReason).catch(() =>
      toast.error("The seller's copy of this order could not be updated")
    );
    setOpen(false);
    setWorking(false);
    toast.success(`Order ${order.id} cancelled`);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="gap-1.5 text-destructive hover:bg-destructive/5 hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <XCircle className="h-4 w-4" aria-hidden />
        Cancel order
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 text-amber-600 dark:text-amber-500"
                aria-hidden
              />
              Cancel this order?
            </DialogTitle>
            <DialogDescription>
              Order{" "}
              <span className="font-semibold tabular-nums">{order.id}</span> for{" "}
              <span className="font-semibold">
                {formatCurrency(order.totals.total)}
              </span>
              . The seller is told it is off. You cannot undo this here, but you
              can order again any time.
            </DialogDescription>
          </DialogHeader>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs font-semibold text-muted-foreground">
              Why are you cancelling?{" "}
              <span className="font-normal">(optional)</span>
            </legend>
            <ul className="space-y-1.5">
              {CANCEL_REASONS.map((option) => (
                <li key={option}>
                  <label
                    htmlFor={`reason-${option}`}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors",
                      reason === option
                        ? "border-primary bg-primary/5 font-medium"
                        : "hover:bg-muted/40"
                    )}
                  >
                    <input
                      type="radio"
                      name="cancel-reason"
                      id={`reason-${option}`}
                      checked={reason === option}
                      onChange={() => setReason(option)}
                      className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                    />
                    {option}
                  </label>
                </li>
              ))}
            </ul>

            {other && (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor="cancel-note" className="text-xs">
                  Tell the seller what happened
                </Label>
                <Textarea
                  id="cancel-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  maxLength={300}
                  placeholder="In a line or two"
                />
              </div>
            )}
          </fieldset>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={working}
            >
              Keep the order
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="gap-1.5"
              onClick={confirm}
              disabled={working}
            >
              <XCircle className="h-4 w-4" aria-hidden />
              Cancel the order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
