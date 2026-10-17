"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronRight,
  Home,
  Briefcase,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatCurrency } from "@/lib/format-currency";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import { buildCartLines, cartTotals, isBuyable } from "../cart-math";
import { clearCart, useCart } from "../cart-store";
import { paymentSummary, type PaymentChoice } from "../orders";
import { placeOrder } from "../orders-store";
import { saveOrder } from "../order-sync";
import PriceDetails from "../PriceDetails";
import { addressLines, type AddressDraft, type DeliveryAddress } from "./address";
import AddressForm from "./AddressForm";
import { removeAddress, saveAddress, useAddresses } from "./addresses-store";
import PaymentMethods from "./PaymentMethods";

type Step = "address" | "summary" | "payment";

const STEPS: { id: Step; number: number; title: string }[] = [
  { id: "address", number: 1, title: "Delivery address" },
  { id: "summary", number: 2, title: "Order summary" },
  { id: "payment", number: 3, title: "Payment" },
];

/**
 * One step of the checkout.
 *
 * Only the step being worked on is open; the ones behind it collapse to what was
 * chosen, with a way to go back and change it. That is the shape every large shop
 * settled on, and the reason is the same here: one decision on screen at a time,
 * and the earlier ones still visible so nothing is agreed to blind.
 */
function StepCard({
  step,
  active,
  done,
  summary,
  onChange,
  children,
}: {
  step: (typeof STEPS)[number];
  active: boolean;
  done: boolean;
  summary?: React.ReactNode;
  onChange?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <section
      aria-label={step.title}
      className={cn(
        "overflow-hidden rounded-xl border bg-card shadow-elevation-1",
        active && "ring-1 ring-primary/30"
      )}
    >
      <div
        className={cn(
          "flex items-center gap-3 px-4 py-3",
          active ? "bg-primary/5" : "bg-muted/30"
        )}
      >
        <span
          className={cn(
            "grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-bold",
            done
              ? "bg-emerald-600 text-white"
              : active
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground"
          )}
        >
          {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : step.number}
        </span>
        <h2 className="text-sm font-bold tracking-wide uppercase">{step.title}</h2>
        {done && onChange && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto h-7 text-primary"
            onClick={onChange}
          >
            Change
          </Button>
        )}
      </div>

      {active ? (
        <div className="px-4 py-4">{children}</div>
      ) : (
        summary && (
          <div className="px-4 py-3 text-sm text-muted-foreground">{summary}</div>
        )
      )}
    </section>
  );
}

/** A saved address, as one choice in the list. */
function SavedAddress({
  address,
  chosen,
  onChoose,
  onRemove,
}: {
  address: DeliveryAddress;
  chosen: boolean;
  onChoose: () => void;
  onRemove: () => void;
}) {
  const Icon = address.kind === "work" ? Briefcase : Home;
  return (
    <li
      className={cn(
        "rounded-lg border p-3 transition-colors",
        chosen ? "border-primary bg-primary/5" : "hover:bg-muted/40"
      )}
    >
      <div className="flex items-start gap-3">
        <input
          type="radio"
          name="delivery-address"
          id={`address-${address.id}`}
          checked={chosen}
          onChange={onChoose}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]"
        />
        <label htmlFor={`address-${address.id}`} className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{address.name}</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground capitalize">
              <Icon className="h-3 w-3" aria-hidden />
              {address.kind}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {address.phone}
            </span>
          </span>
          <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
            {addressLines(address).slice(1, -1).join(", ")}
          </span>
        </label>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={onRemove}
          aria-label={`Remove the address for ${address.name}`}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </li>
  );
}

/**
 * Address, then what is being bought, then how it is paid for.
 *
 * Nothing is charged. There is no payment gateway wired into this app, and
 * pretending otherwise would be the one dishonest screen in it — so the payment
 * step records the buyer's choice and says plainly that the money is settled with
 * the seller directly. Everything else is real: the address is kept, the order is
 * kept, and the totals are the ones the cart showed.
 */
export default function CheckoutClient() {
  const router = useRouter();
  const items = useItems();
  const cart = useCart();
  const addresses = useAddresses();
  const hydrated = useHydrated();

  const [step, setStep] = useState<Step>("address");
  const [chosenId, setChosenId] = useState("");
  const [adding, setAdding] = useState(false);
  /**
   * Null until the buyer has finished saying how they will pay — a method with no
   * app, bank or card behind it is not an answer, and the button stays off.
   */
  const [payment, setPayment] = useState<PaymentChoice | null>(null);
  const [placing, setPlacing] = useState(false);

  const records = useMemo(() => items.filter(isBuyable), [items]);
  const lines = useMemo(() => buildCartLines(records, cart), [records, cart]);
  const totals = cartTotals(lines);

  /** The address being delivered to: the one picked, else the newest saved. */
  const chosen =
    addresses.find((row) => row.id === chosenId) ?? addresses[0] ?? null;

  function onSaved(draft: AddressDraft) {
    const saved = saveAddress(draft);
    if (!saved) return;
    setChosenId(saved.id);
    setAdding(false);
    setStep("summary");
  }

  function remove(address: DeliveryAddress) {
    if (!removeAddress(address.id)) return;
    if (chosenId === address.id) setChosenId("");
    toast.success("Address removed");
  }

  function place() {
    if (!chosen || !payment || lines.length === 0) return;
    setPlacing(true);
    const order = placeOrder(lines, chosen, payment);
    if (!order) {
      setPlacing(false);
      toast.error("Could not place the order");
      return;
    }
    // Creating the invoice saves the order again, so a failed save here loses nothing.
    void saveOrder(order).catch(() => undefined);
    // The cart has become the order, so it goes; the confirmation page reads from
    // the order from here on.
    clearCart();
    router.push(`/marketplace/shop/orders/${encodeURIComponent(order.id)}`);
  }

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="h-72 animate-pulse rounded-xl bg-muted/40" />
          <div className="h-48 animate-pulse rounded-xl bg-muted/30" />
        </div>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-md rounded-xl border border-dashed bg-muted/20 p-10 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60 text-muted-foreground">
            <ShoppingCart className="h-6 w-6 opacity-60" aria-hidden />
          </span>
          <p className="mt-4 font-medium">There is nothing to pay for</p>
          <p className="mx-auto mt-1.5 text-sm text-muted-foreground">
            Your cart is empty. Add something from the shop and come back.
          </p>
          <Button size="sm" className="mt-5 gap-1.5" asChild>
            <Link href="/marketplace/shop">
              <Store className="h-4 w-4" aria-hidden />
              Browse the shop
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const addressStep = STEPS[0];
  const summaryStep = STEPS[1];
  const paymentStep = STEPS[2];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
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
            <Link href="/marketplace/shop/cart" className="hover:text-foreground">
              Cart
            </Link>
          </li>
          <li aria-hidden className="flex items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </li>
          <li aria-current="page" className="text-foreground">
            Checkout
          </li>
        </ol>
      </nav>

      <h1 className="font-display mb-5 text-2xl font-bold tracking-tight">
        Checkout
      </h1>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3">
          {/* 1 — where it goes ------------------------------------------- */}
          <StepCard
            step={addressStep}
            active={step === "address"}
            done={step !== "address" && !!chosen}
            onChange={() => {
              setAdding(false);
              setStep("address");
            }}
            summary={
              chosen && (
                <>
                  <span className="font-semibold text-foreground">
                    {chosen.name}
                  </span>{" "}
                  · {chosen.phone}
                  <span className="mt-0.5 block">
                    {addressLines(chosen).slice(1, -1).join(", ")}
                  </span>
                </>
              )
            }
          >
            {addresses.length > 0 && !adding && (
              <>
                <ul className="space-y-2">
                  {addresses.map((address) => (
                    <SavedAddress
                      key={address.id}
                      address={address}
                      chosen={chosen?.id === address.id}
                      onChoose={() => setChosenId(address.id)}
                      onRemove={() => remove(address)}
                    />
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={!chosen}
                    onClick={() => setStep("summary")}
                  >
                    Deliver to this address
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => setAdding(true)}
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                    Add a new address
                  </Button>
                </div>
              </>
            )}

            {(adding || addresses.length === 0) && (
              <AddressForm
                onSave={onSaved}
                onCancel={
                  addresses.length > 0 ? () => setAdding(false) : undefined
                }
              />
            )}
          </StepCard>

          {/* 2 — what is being bought ------------------------------------ */}
          <StepCard
            step={summaryStep}
            active={step === "summary"}
            done={step === "payment"}
            onChange={() => setStep("summary")}
            summary={`${totals.items} ${
              totals.items === 1 ? "item" : "items"
            } · ${formatCurrency(totals.total)}`}
          >
            <ul className="divide-y">
              {lines.map((line) => (
                <li
                  key={line.record.id}
                  className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {line.record.item}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {line.quantity} × {formatCurrency(line.unit.total)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatCurrency(line.amounts.total)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => setStep("payment")}>
                Continue to payment
              </Button>
              <Button variant="ghost" className="gap-1.5" asChild>
                <Link href="/marketplace/shop/cart">Edit the cart</Link>
              </Button>
            </div>
          </StepCard>

          {/* 3 — how it is paid for -------------------------------------- */}
          <StepCard step={paymentStep} active={step === "payment"} done={false}>
            <PaymentMethods onChange={setPayment} />

            {/* Said here, before the button, rather than discovered after it. */}
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-dashed bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                No card is charged here, and no card details are saved or sent
                anywhere. Placing the order records it for the seller with the
                method you picked — the payment itself is settled with them
                directly.
              </span>
            </p>

            <Button
              type="button"
              size="lg"
              className="mt-3 w-full gap-1.5"
              onClick={place}
              disabled={placing || !chosen || !payment}
            >
              {placing && <LoadingSpinner size="sm" />}
              Place order · {formatCurrency(totals.total)}
            </Button>
            {/* Why the button is off, rather than leaving it to be guessed at. */}
            {!chosen ? (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Add a delivery address first.
              </p>
            ) : payment ? (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Paying by{" "}
                <span className="font-semibold text-foreground">
                  {paymentSummary(payment)}
                </span>
              </p>
            ) : (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Finish choosing how you will pay.
              </p>
            )}
          </StepCard>
        </div>

        {/* The same breakdown the cart showed, so nothing changes at the end. */}
        <div className="lg:sticky lg:top-[4.25rem]">
          <PriceDetails lines={lines} />
        </div>
      </div>
    </div>
  );
}
