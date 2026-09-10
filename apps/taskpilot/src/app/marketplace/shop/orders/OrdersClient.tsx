"use client";

import Link from "next/link";
import { ChevronRight, PackageCheck, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { deliveryEstimate, isCancelled } from "../orders";
import { useOrders } from "../orders-store";
import { OrderRatingGlance } from "./[orderId]/RateOrder";

/** The date an order was placed, said the short way. */
function placedOn(placedAt: string): string {
  const at = new Date(placedAt);
  if (Number.isNaN(at.getTime())) return "";
  return at.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Every order this browser has placed, newest first.
 *
 * Kept in the browser alongside the catalogue, so this is the buyer's own record
 * rather than a shared one — the same caveat the product page gives about links.
 */
export default function OrdersClient() {
  const orders = useOrders();
  const hydrated = useHydrated();
  const cancelledCount = orders.filter(isCancelled).length;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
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
            Your orders
          </li>
        </ol>
      </nav>

      <header className="mb-5 flex items-center gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20">
          <PackageCheck className="h-5 w-5 text-primary" aria-hidden />
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Your orders
          </h1>
          <p className="text-sm text-muted-foreground">
            {orders.length > 0
              ? // Cancelled ones are counted separately rather than folded in, so
                // "3 orders" never quietly includes one that is off.
                [
                  `${orders.length} ${orders.length === 1 ? "order" : "orders"}`,
                  cancelledCount > 0 ? `${cancelledCount} cancelled` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Orders you place show up here"}
          </p>
        </div>
      </header>

      {!hydrated ? (
        <div className="h-40 animate-pulse rounded-xl bg-muted/40" />
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-10 text-center">
          <p className="text-sm font-medium">No orders yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Anything you order from the shop is listed here with its total and
            where it is going.
          </p>
          <Button size="sm" className="mt-4 gap-1.5" asChild>
            <Link href="/marketplace/shop">
              <Store className="h-4 w-4" aria-hidden />
              Browse the shop
            </Link>
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/marketplace/shop/orders/${encodeURIComponent(order.id)}`}
                className="flex items-center gap-3 rounded-xl border bg-card p-4 shadow-elevation-1 transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold tabular-nums">
                      {order.id}
                    </span>
                    {/* Where an order stands, on the row — so a cancelled one is
                        not mistaken for something still on its way. */}
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[0.6875rem] font-bold",
                        isCancelled(order)
                          ? "bg-destructive/10 text-destructive"
                          : "bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {isCancelled(order) ? "Cancelled" : "Placed"}
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {placedOn(order.placedAt)} ·{" "}
                    {order.lines.map((line) => line.item).join(", ")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {isCancelled(order)
                      ? "Cancelled by you"
                      : `Arriving by ${deliveryEstimate(order.placedAt)}`}{" "}
                    · {order.payment.label}
                    {order.payment.detail ? ` · ${order.payment.detail}` : ""}
                  </p>
                  {!isCancelled(order) && (
                    <span className="mt-1 block">
                      <OrderRatingGlance order={order} />
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "font-display slashed-zero shrink-0 text-sm font-extrabold tabular-nums",
                    isCancelled(order) && "text-muted-foreground line-through"
                  )}
                >
                  {formatCurrency(order.totals.total)}
                </span>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
