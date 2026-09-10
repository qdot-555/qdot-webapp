"use client";

import Link from "next/link";
import {
  ArrowRight,
  ClipboardCopy,
  Package,
  ShoppingCart,
  Trash2,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import { cartTotals, orderSummary, type CartLine } from "./cart-math";
import { clearCart, replaceCart, setQuantity } from "./cart-store";
import { useTranslate } from "./locale-store";
import QuantityStepper from "./QuantityStepper";

/** The line's picture, small, so a buyer recognises the cart at a glance. */
function Thumb({ line }: { line: CartLine }) {
  const cover = mediaOf(line.record).find((item) => item.kind === "image");
  return (
    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border bg-white dark:bg-muted/20">
      {cover ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={cover.dataUrl}
          alt=""
          aria-hidden
          loading="lazy"
          className="h-full w-full object-contain p-1"
        />
      ) : (
        <Package className="h-4 w-4 text-muted-foreground opacity-60" aria-hidden />
      )}
    </span>
  );
}

/**
 * The buyer's cart beside the grid: what it comes to, the way on, and what they
 * picked — in that order, because the amount and the button are what a buyer
 * looks over here for.
 *
 * A glance rather than a page. Settling the order — the address and the payment —
 * happens on the cart's own page, which is what the button leads to. Copying the
 * summary stays as a way to send the order to the seller on whatever channel they
 * already use.
 */
export default function CartPanel({ lines }: { lines: CartLine[] }) {
  const t = useTranslate();
  const totals = cartTotals(lines);

  /** "2 units", or "1 unit" — the phrase, so each language keeps its own. */
  const unitsPhrase = (count: number) =>
    t(count === 1 ? "unitCount" : "unitsCount", { count });

  /**
   * Clearing throws away every quantity the buyer set, one tap from the cart, so
   * it is offered back rather than confirmed first — an extra dialog on the way
   * to something this ordinary is worse than a way out afterwards.
   */
  function clear() {
    const previous = Object.fromEntries(
      lines.map((line) => [line.record.id, line.quantity])
    );
    if (!clearCart()) return;
    toast.success(t("cartCleared"), {
      action: { label: t("undo"), onClick: () => replaceCart(previous) },
    });
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(orderSummary(lines));
      toast.success(t("summaryCopied"));
    } catch {
      toast.error(t("summaryFailed"));
    }
  }

  return (
    <aside
      aria-label={t("cart")}
      className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-elevation-1"
    >
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <ShoppingCart className="h-4 w-4 text-primary" aria-hidden />
          {t("cart")}
          {totals.units > 0 && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary tabular-nums">
              {totals.units}
            </span>
          )}
        </h2>
        {lines.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-muted-foreground hover:text-destructive"
            onClick={clear}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            {t("clear")}
          </Button>
        )}
      </div>

      {lines.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          {t("cartEmpty")}
        </p>
      ) : (
        <>
          {/* What it comes to and the way on, at the top where a shop puts them:
              a buyer who has decided should not have to scroll past their own
              cart to leave it. */}
          <div className="border-b px-4 py-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm text-muted-foreground">
                {t("subtotalUnits", { count: unitsPhrase(totals.units) })}
              </span>
              <span className="font-display slashed-zero text-xl font-extrabold tabular-nums">
                {formatCurrency(totals.total)}
              </span>
            </div>

            {/* Free because there is no courier rate card to price it from — the
                same thing the cards, the cart page and the order all say. */}
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Truck className="h-3.5 w-3.5" aria-hidden />
              {t("orderGetsFreeDelivery")}
            </p>

            <Button className="mt-3 w-full gap-1.5 rounded-full" asChild>
              <Link href="/marketplace/shop/cart">
                {t("goToCart")}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </Button>
          </div>

          {/* A long cart scrolls inside the panel so the subtotal stays in view. */}
          <ul className="max-h-[20rem] divide-y overflow-y-auto">
            {lines.map((line) => (
              <li key={line.record.id} className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <Thumb line={line} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className="line-clamp-2 text-sm font-medium"
                        title={line.record.item}
                      >
                        {line.record.item}
                      </p>
                      <span className="font-display slashed-zero shrink-0 text-sm font-bold tabular-nums">
                        {formatCurrency(line.amounts.total)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      {line.quantity} × {formatCurrency(line.unit.total)}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <QuantityStepper
                        value={line.quantity}
                        onChange={(next) => setQuantity(line.record.id, next)}
                        itemName={line.record.item}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setQuantity(line.record.id, 0)}
                        aria-label={t("removeNamed", { item: line.record.item })}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {/* The subtotal above is the figure that matters; this is what it is
              made of, for a buyer who wants the tax spelled out before they
              commit to anything. */}
          <dl className="space-y-1.5 border-t px-4 py-3 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("items")}</dt>
              <dd className="text-muted-foreground tabular-nums">
                {t(totals.items === 1 ? "itemCount" : "itemsCount", {
                  count: totals.items,
                })}{" "}
                · {unitsPhrase(totals.units)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("taxableValue")}</dt>
              <dd className="tabular-nums">{formatCurrency(totals.taxable)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{t("tax")}</dt>
              <dd className="tabular-nums">{formatCurrency(totals.tax)}</dd>
            </div>
          </dl>

          <div className="border-t px-4 py-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full gap-1.5 text-muted-foreground"
              onClick={copySummary}
            >
              <ClipboardCopy className="h-3.5 w-3.5" aria-hidden />
              {t("copySummary")}
            </Button>
          </div>
        </>
      )}
    </aside>
  );
}
