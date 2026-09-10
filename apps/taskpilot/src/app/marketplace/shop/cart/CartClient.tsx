"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Package,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { useHydrated } from "@/lib/use-hydrated";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import {
  buildCartLines,
  cartTotals,
  invoiceDiscount,
  isBuyable,
  type CartLine,
} from "../cart-math";
import { clearCart, replaceCart, setQuantity, useCart } from "../cart-store";
import PriceDetails from "../PriceDetails";
import QuantityStepper from "../QuantityStepper";
import { cartRecommendations, productHref } from "../recommendations";
import ShopItemCard from "../ShopItemCard";

const CHECKOUT_HREF = "/marketplace/shop/checkout";

/** The picture, or the same labelled placeholder the grid uses. */
function LineImage({ line }: { line: CartLine }) {
  const cover = mediaOf(line.record)[0];
  return (
    <Link
      href={productHref(line.record.id)}
      aria-label={`View ${line.record.item}`}
      className="block h-20 w-20 shrink-0 overflow-hidden rounded-lg border bg-muted/30 sm:h-24 sm:w-24"
    >
      {cover && cover.kind !== "video" ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={cover.dataUrl}
          alt={line.record.item}
          className="h-full w-full object-contain"
        />
      ) : (
        <span className="grid h-full w-full place-items-center text-muted-foreground">
          <Package className="h-6 w-6 opacity-60" aria-hidden />
        </span>
      )}
    </Link>
  );
}

/** One cart line: what it is, what it costs, and how many. */
function CartRow({ line }: { line: CartLine }) {
  const discount = invoiceDiscount(line.record);
  const unitCode = line.record.primaryUnit?.trim();

  return (
    <li className="flex gap-3 p-4 sm:gap-4">
      <LineImage line={line} />

      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold sm:text-base">
          <Link
            href={productHref(line.record.id)}
            title={line.record.item}
            className="line-clamp-2 hover:text-primary focus-visible:text-primary focus-visible:outline-none"
          >
            {line.record.item}
          </Link>
        </h3>

        <p className="mt-1">
          <span className="font-display slashed-zero align-middle text-base font-extrabold tabular-nums sm:text-lg">
            {formatCurrency(line.unit.total)}
          </span>
          <span className="ml-1 align-middle text-xs text-muted-foreground">
            {unitCode ? `per ${unitCode}` : "each"}
          </span>
        </p>

        {/* Said here as well as on the item's page, because this is where a buyer
            settles the order — and said as what it is, since the totals below do
            not include it. */}
        {discount && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">
              Discount on invoice:{" "}
              {discount.mode === "amount"
                ? formatCurrency(discount.value)
                : `${discount.value}%`}
            </span>{" "}
            applied when the seller raises the invoice
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <QuantityStepper
            value={line.quantity}
            onChange={(next) => setQuantity(line.record.id, next)}
            itemName={line.record.item}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-muted-foreground hover:text-destructive"
            onClick={() => setQuantity(line.record.id, 0)}
            aria-label={`Remove ${line.record.item} from cart`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            Remove
          </Button>
          {/* The line total, so a buyer checking the arithmetic does not have to
              do the multiplication themselves. */}
          <span className="ml-auto text-sm font-semibold tabular-nums">
            {formatCurrency(line.amounts.total)}
          </span>
        </div>
      </div>
    </li>
  );
}

/**
 * The cart on a page of its own — what "Go to cart" leads to.
 *
 * The panel beside the grid is for glancing at while shopping; this is where a
 * buyer settles the order before paying, so it has room for the pictures, the
 * unit prices, the whole breakdown, and suggestions underneath for the thing they
 * forgot.
 */
export default function CartClient() {
  const items = useItems();
  const cart = useCart();
  const hydrated = useHydrated();

  const records = useMemo(() => items.filter(isBuyable), [items]);
  const lines = useMemo(() => buildCartLines(records, cart), [records, cart]);
  const totals = cartTotals(lines);

  const suggestions = useMemo(
    () => cartRecommendations(records, lines.map((line) => line.record), 4),
    [records, lines]
  );

  /** Offered back rather than confirmed first, as it is in the side panel. */
  function clear() {
    const previous = Object.fromEntries(
      lines.map((line) => [line.record.id, line.quantity])
    );
    if (!clearCart()) return;
    toast.success("Cart cleared", {
      action: { label: "Undo", onClick: () => replaceCart(previous) },
    });
  }

  return (
    <div
      className={`mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8 ${
        lines.length > 0 ? "pb-28 lg:pb-8" : ""
      }`}
    >
      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/marketplace/shop" className="hover:text-foreground">
              Shop
            </Link>
          </li>
          <li aria-hidden className="flex items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </li>
          <li aria-current="page" className="text-foreground">
            Cart
          </li>
        </ol>
      </nav>

      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20">
            <ShoppingCart className="h-5 w-5 text-primary" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Your cart
            </h1>
            <p className="text-sm text-muted-foreground">
              {totals.units > 0
                ? `${totals.items} ${totals.items === 1 ? "item" : "items"} · ${totals.units} ${
                    totals.units === 1 ? "unit" : "units"
                  }`
                : "Nothing in here yet"}
            </p>
          </div>
        </div>

        {lines.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 text-muted-foreground hover:text-destructive"
            onClick={clear}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            Clear cart
          </Button>
        )}
      </header>

      {/* Same reason as the product page: the cart is read from the browser, so
          the server render has nothing in it and "empty" would flash first. */}
      {!hydrated ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="h-64 animate-pulse rounded-xl bg-muted/40" />
          <div className="h-48 animate-pulse rounded-xl bg-muted/30" />
        </div>
      ) : lines.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-10 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60 text-muted-foreground">
            <ShoppingCart className="h-6 w-6 opacity-60" aria-hidden />
          </span>
          <p className="mt-4 text-sm font-medium">Your cart is empty</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Add something from the shop and it will show up here with the total.
          </p>
          <Button size="sm" className="mt-4 gap-1.5" asChild>
            <Link href="/marketplace/shop">
              <Store className="h-4 w-4" aria-hidden />
              Browse the shop
            </Link>
          </Button>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-elevation-1">
            {lines.map((line) => (
              <CartRow key={line.record.id} line={line} />
            ))}
          </ul>

          <div className="lg:sticky lg:top-[4.25rem]">
            <PriceDetails lines={lines}>
              <Button size="lg" className="w-full gap-1.5" asChild>
                <Link href={CHECKOUT_HREF}>Proceed to pay</Link>
              </Button>
              <p className="mt-2 text-center text-[0.6875rem] leading-relaxed text-muted-foreground">
                Delivery address next, then how you want to pay.
              </p>
            </PriceDetails>

            <Button variant="ghost" className="mt-2 w-full gap-1.5" asChild>
              <Link href="/marketplace/shop">
                <Store className="h-4 w-4" aria-hidden />
                Keep shopping
              </Link>
            </Button>
          </div>
        </div>
      )}

      {/* What the buyer forgot, worked out from what is already in the cart. */}
      {hydrated && suggestions.length > 0 && (
        <section aria-labelledby="cart-also-heading" className="mt-12">
          <h2
            id="cart-also-heading"
            className="font-display mb-3 text-lg font-bold tracking-tight"
          >
            Buyers also add these
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {suggestions.map((record) => (
              <ShopItemCard
                key={record.id}
                record={record}
                inCart={cart[record.id] ?? 0}
              />
            ))}
          </div>
        </section>
      )}

      {/* On a phone the price panel is a scroll away, so the total and the way
          forward stay pinned to the bottom. */}
      {hydrated && lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-2.5 shadow-elevation-3 backdrop-blur-sm lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="font-display slashed-zero text-base font-extrabold tabular-nums">
                {formatCurrency(totals.total)}
              </p>
            </div>
            <Button className="gap-1.5" asChild>
              <Link href={CHECKOUT_HREF}>Proceed to pay</Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
