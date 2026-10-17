"use client";

import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  ClipboardCopy,
  PackageSearch,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { useHydrated } from "@/lib/use-hydrated";
import { addressLines } from "../../checkout/address";
import { canCancel, deliveryEstimate, isCancelled, orderText } from "../../orders";
import { useOrder } from "../../orders-store";
import CancelOrder from "./CancelOrder";
import OrderInvoice from "./OrderInvoice";
import RateOrder from "./RateOrder";

interface OrderClientProps {
  /** The order id out of the URL, so the confirmation survives a reload. */
  orderId: string;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className={strong ? "text-sm font-semibold" : "text-sm text-muted-foreground"}>
        {label}
      </dt>
      <dd
        className={`tabular-nums ${
          strong ? "font-display text-base font-extrabold" : "text-sm font-medium"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * The confirmation: what was ordered, where it is going and when it should
 * arrive.
 *
 * Read from the stored order rather than the cart, so it still says the right
 * thing after a reload, and still says it if the seller changes a price
 * afterwards.
 */
export default function OrderClient({ orderId }: OrderClientProps) {
  const order = useOrder(orderId);
  const hydrated = useHydrated();

  async function copy() {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(orderText(order));
      toast.success("Order summary copied");
    } catch {
      toast.error("Could not copy the summary");
    }
  }

  // Orders live in the browser, so the server renders none of them and the "not
  // found" case would flash before the store is read.
  if (!hydrated) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <div className="h-64 animate-pulse rounded-xl bg-muted/40" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-md rounded-xl border border-dashed bg-muted/20 p-10 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60 text-muted-foreground">
            <PackageSearch className="h-6 w-6 opacity-70" aria-hidden />
          </span>
          <p className="mt-4 font-medium">No order with that number here</p>
          <p className="mx-auto mt-1.5 text-sm text-muted-foreground">
            Orders are kept in the browser they were placed in, so a link opened
            somewhere else will not find one.
          </p>
          <Button size="sm" className="mt-5 gap-1.5" asChild>
            <Link href="/marketplace/shop/orders">
              <PackageSearch className="h-4 w-4" aria-hidden />
              Your orders
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const cancelled = isCancelled(order);
  const cancelledOn = order.cancelledAt
    ? new Date(order.cancelledAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 lg:py-8">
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
          <li>
            <Link href="/marketplace/shop/orders" className="hover:text-foreground">
              Your orders
            </Link>
          </li>
          <li aria-hidden className="flex items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </li>
          <li aria-current="page" className="text-foreground tabular-nums">
            {order.id}
          </li>
        </ol>
      </nav>

      {/* The one thing the buyer came here to be told ---------------------- */}
      {cancelled ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center">
          <XCircle className="mx-auto h-10 w-10 text-destructive" aria-hidden />
          <h1 className="font-display mt-2 text-2xl font-bold tracking-tight">
            Order cancelled
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Order number{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {order.id}
            </span>
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Cancelled on {cancelledOn}
            {order.cancelReason ? ` — ${order.cancelReason}` : ""}. Nothing is
            owed, and nothing was charged.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/5 p-5 text-center">
          <CheckCircle2
            className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          <h1 className="font-display mt-2 text-2xl font-bold tracking-tight">
            Order placed
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Order number{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {order.id}
            </span>
          </p>
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-background px-3 py-1.5 text-sm font-semibold shadow-elevation-1">
            <Truck className="h-4 w-4 text-primary" aria-hidden />
            Arriving by {deliveryEstimate(order.placedAt)}
          </p>
        </div>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border bg-card p-4 shadow-elevation-1">
          <h2 className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
            Delivering to
          </h2>
          <address className="text-sm leading-relaxed not-italic">
            {addressLines(order.address).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </address>
        </section>

        <section className="rounded-xl border bg-card p-4 shadow-elevation-1">
          <h2 className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
            Payment
          </h2>
          <p className="text-sm font-semibold">{order.payment.label}</p>
          {/* The app, the bank or "Visa ending 1111" — how the buyer recognises
              which one they meant. Never a card number; see payment.ts. */}
          {order.payment.detail && (
            <p className="text-sm text-muted-foreground">{order.payment.detail}</p>
          )}
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {cancelled
              ? "Nothing was charged in the app, and nothing is owed now that the order is off."
              : "Nothing has been charged in the app. Settle the amount with the seller using this method."}
          </p>
        </section>
      </div>

      <section className="mt-4 overflow-hidden rounded-xl border bg-card shadow-elevation-1">
        <h2 className="border-b px-4 py-3 text-xs font-bold tracking-wide text-muted-foreground uppercase">
          What you ordered
        </h2>
        <ul className="divide-y">
          {order.lines.map((line) => (
            <li
              key={line.itemId}
              className="flex items-baseline justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{line.item}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {line.quantity}
                  {line.unitCode ? ` ${line.unitCode}` : ""} ×{" "}
                  {formatCurrency(line.unitTotal)}
                </p>
              </div>
              <span className="text-sm font-semibold tabular-nums">
                {formatCurrency(line.total)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="divide-y border-t px-4 py-2">
          <Row label="Taxable value" value={formatCurrency(order.totals.taxable)} />
          <Row label="Tax" value={formatCurrency(order.totals.tax)} />
          <Row label="Delivery" value="Free" />
          {/* "Order total", not "paid" — nothing has been, and a cancelled order
              never will be. */}
          <Row label="Order total" value={formatCurrency(order.totals.total)} strong />
        </dl>

      </section>

      {/* Rating comes from an order and nowhere else — but there is nothing to
          rate on an order that was called off. */}
      {!cancelled && <RateOrder order={order} />}

      <div className="mt-4 flex flex-wrap gap-2">
        <OrderInvoice order={order} />
        <Button type="button" variant="outline" className="gap-1.5" onClick={copy}>
          <ClipboardCopy className="h-4 w-4" aria-hidden />
          Copy order summary
        </Button>
        {canCancel(order) && <CancelOrder order={order} />}
        <Button variant="ghost" className="gap-1.5" asChild>
          <Link href="/marketplace/shop">
            <Store className="h-4 w-4" aria-hidden />
            Keep shopping
          </Link>
        </Button>
        <Button variant="ghost" className="gap-1.5" asChild>
          <Link href="/marketplace/shop/orders">
            <PackageSearch className="h-4 w-4" aria-hidden />
            Your orders
          </Link>
        </Button>
      </div>
    </div>
  );
}
