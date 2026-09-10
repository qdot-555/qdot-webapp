"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Link2,
  Package,
  PackageX,
  ShoppingCart,
  Store,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { unitLabel } from "@/lib/units";
import { useHydrated } from "@/lib/use-hydrated";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import { isBuyable, unitAmounts } from "../cart-math";
import { setQuantity, useCart } from "../cart-store";
import ItemRating from "../ItemRating";
import { descriptionParagraphs } from "../item-text";
import { ServiceBrief, ServiceChips } from "../ServiceInfo";
import QuantityStepper from "../QuantityStepper";
import { recommendedItems } from "../recommendations";
import ShopItemCard from "../ShopItemCard";
import WishlistButton from "../WishlistButton";
import ItemReviews from "./ItemReviews";
import ProductGallery from "./ProductGallery";

interface ProductClientProps {
  /** Item id out of the URL, which is what makes the address shareable. */
  id: string;
}

/** A message with a way out, for the two cases where there is nothing to show. */
function Missing({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Package;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md rounded-xl border border-dashed bg-muted/20 p-10 text-center">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60 text-muted-foreground">
        <Icon className="h-6 w-6 opacity-70" aria-hidden />
      </span>
      <p className="mt-4 font-medium">{title}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">
        {children}
      </p>
      <Button size="sm" className="mt-5 gap-1.5" asChild>
        <Link href="/marketplace/shop">
          <Store className="h-4 w-4" aria-hidden />
          Back to the shop
        </Link>
      </Button>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

/**
 * One item on a page of its own, at an address that can be shared.
 *
 * The grid is where a buyer browses; this is where they decide. So it carries
 * everything the card leaves out — every picture, the full description, the tax
 * breakdown and the seller's codes — and closes with the nearest few other items,
 * which is what stops a page like this being a dead end.
 */
export default function ProductClient({ id }: ProductClientProps) {
  const items = useItems();
  const cart = useCart();
  const hydrated = useHydrated();

  const record = items.find((item) => item.id === id) ?? null;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied — anyone you send it to lands on this item");
    } catch {
      toast.error("Could not copy the link");
    }
  }

  // The catalogue lives in the browser, so the server renders an empty store and
  // every item would read as missing for a moment. Waiting one render is better
  // than flashing "not found" at someone whose item is there.
  if (!hydrated) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-square animate-pulse rounded-xl bg-muted/50" />
          <div className="space-y-3">
            <div className="h-7 w-2/3 animate-pulse rounded bg-muted/50" />
            <div className="h-5 w-1/3 animate-pulse rounded bg-muted/40" />
            <div className="h-24 animate-pulse rounded-xl bg-muted/30" />
          </div>
        </div>
      </div>
    );
  }

  if (!record) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <Missing icon={PackageX} title="This item is not here">
          It may have been deleted. The catalogue is also kept in the browser it
          was entered in, so a link opened on a different device or browser will
          not find it.
        </Missing>
      </div>
    );
  }

  if (!isBuyable(record)) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <Missing icon={PackageX} title={`${record.item} is not on sale`}>
          The seller has taken this one out of the shop. Everything else is still
          there.
        </Missing>
      </div>
    );
  }

  const media = mediaOf(record);
  const unit = unitAmounts(record);
  const inCart = cart[record.id] ?? 0;
  const type = record.type === "service" ? "Service" : "Product";
  const unitCode = record.primaryUnit?.trim();
  const unitName = unitCode ? (unitLabel(unitCode) ?? unitCode) : "";
  const paragraphs = descriptionParagraphs(record.description);
  const also = recommendedItems(items, record);

  const discount = Number(record.discount ?? "");
  const hasDiscount = Number.isFinite(discount) && discount > 0;

  const specs = [
    { label: "Type", value: type },
    { label: "Category", value: record.category?.trim() ?? "" },
    { label: "HSN / SAC", value: record.hsn ?? "" },
    { label: "Sold in", value: unitName },
    { label: "Barcode", value: record.barcode?.trim() ?? "" },
    // A discount the seller applies when they raise the invoice. It is not in
    // the figures above and nothing takes it off the cart, so it is stated as a
    // fact about the item rather than sitting inside a breakdown that adds up.
    {
      label: "Discount on invoice",
      value: hasDiscount
        ? record.discountMode === "amount"
          ? formatCurrency(discount)
          : `${discount}%`
        : "",
    },
    {
      label: "Listed",
      value: record.createdAt
        ? new Date(record.createdAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "",
    },
  ].filter((spec) => spec.value);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Where you are, and the way back ---------------------------------- */}
      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/marketplace" className="hover:text-foreground">
              Marketplace
            </Link>
          </li>
          {/* A list may only hold list items, separators included. */}
          <li aria-hidden className="flex items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </li>
          <li>
            <Link href="/marketplace/shop" className="hover:text-foreground">
              Shop
            </Link>
          </li>
          <li aria-hidden className="flex items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </li>
          <li aria-current="page" className="max-w-[16rem] truncate text-foreground">
            {record.item}
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
        {/* Pictures --------------------------------------------------------- */}
        <div className="lg:sticky lg:top-[4.25rem] lg:self-start">
          {/* Keyed by the item, so following a suggestion starts on the new
              item's first picture instead of the slot the last one was on. */}
          <ProductGallery
            key={record.id}
            title={record.item}
            media={media}
          />
        </div>

        {/* What it is, and what it costs ------------------------------------ */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex rounded-md border bg-muted/70 px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">
              {type}
            </span>
            {record.category?.trim() && (
              <span className="text-xs text-muted-foreground">
                {record.category.trim()}
              </span>
            )}
            {inCart > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                <Check className="h-3 w-3" aria-hidden />
                {inCart} in cart
              </span>
            )}
          </div>

          <h1 className="font-display mt-2 text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
            {record.item}
          </h1>

          {/* Absent entirely until a buyer who ordered it has rated it. */}
          <ItemRating itemId={record.id} size="md" className="mt-2" />

          {/* How long it takes and where it happens — the first two questions
              about a service, so they sit above the price, not below it. */}
          <ServiceChips record={record} />

          <div className="mt-5 rounded-xl border bg-card/70 p-4 shadow-elevation-1">
            {unit ? (
              <>
                <p className="flex flex-wrap items-baseline gap-2">
                  <span className="font-display slashed-zero text-3xl leading-none font-extrabold tabular-nums">
                    {formatCurrency(unit.total)}
                  </span>
                  <span className="text-sm font-medium text-muted-foreground">
                    {unitName ? `per ${unitName}` : "each"}
                  </span>
                </p>

                <dl className="mt-3 divide-y border-t pt-1">
                  <Row label="Taxable value" value={formatCurrency(unit.taxable)} />
                  <Row
                    label={`Tax${record.taxRate ? ` (${record.taxRate}%)` : ""}`}
                    value={formatCurrency(unit.tax)}
                  />
                  <Row label="Invoice value" value={formatCurrency(unit.total)} />
                </dl>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                The seller has not put a price on this one — ask them for a quote.
              </p>
            )}
          </div>

          {/* Buying ------------------------------------------------------- */}
          {unit && (
            <div className="mt-4 space-y-2.5">
              {inCart > 0 ? (
                <>
                  <div className="flex items-center gap-2">
                    <QuantityStepper
                      value={inCart}
                      onChange={(next) => setQuantity(record.id, next)}
                      itemName={record.item}
                      className="flex-1 justify-between"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setQuantity(record.id, 0)}
                      aria-label={`Remove ${record.item} from cart`}
                      className="shrink-0 hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {inCart} × {formatCurrency(unit.total)} ={" "}
                    <span className="font-semibold text-foreground tabular-nums">
                      {formatCurrency(unit.total * inCart)}
                    </span>
                  </p>
                  <Button variant="outline" className="w-full gap-1.5" asChild>
                    <Link href="/marketplace/shop/cart">
                      <ShoppingCart className="h-4 w-4" aria-hidden />
                      Go to the cart
                    </Link>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="lg"
                  className="w-full gap-2"
                  onClick={() => {
                    setQuantity(record.id, 1);
                    toast.success(`${record.item} added to cart`);
                  }}
                  aria-label={`Add ${record.item} to cart`}
                >
                  <ShoppingCart className="h-4 w-4" aria-hidden />
                  Add to cart
                </Button>
              )}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* Saving is the other thing a buyer might want to do here, so it
                sits with the rest of them rather than over the picture. */}
            <WishlistButton
              itemId={record.id}
              itemName={record.item}
              variant="inline"
              withLabel
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={copyLink}
            >
              <Link2 className="h-4 w-4" aria-hidden />
              Copy link
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5" asChild>
              <Link href="/marketplace/shop">
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Keep browsing
              </Link>
            </Button>
          </div>

          {/* The seller's own words ---------------------------------------- */}
          {paragraphs.length > 0 && (
            <section className="mt-7">
              <h2 className="mb-2 text-sm font-semibold tracking-tight">
                About this {type.toLowerCase()}
              </h2>
              <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                {paragraphs.map((line, index) => (
                  <p key={`${index}-${line.slice(0, 12)}`}>{line}</p>
                ))}
              </div>
            </section>
          )}

          {/* What the price covers, when it can be booked, and the rest of what
              a service has to answer for itself. */}
          <ServiceBrief record={record} />

          {specs.length > 0 && (
            <section className="mt-7">
              <h2 className="mb-2 text-sm font-semibold tracking-tight">Details</h2>
              <dl className="divide-y rounded-xl border bg-card/50 px-4 py-1">
                {specs.map((spec) => (
                  <Row key={spec.label} label={spec.label} value={spec.value} />
                ))}
              </dl>
            </section>
          )}

          <ItemReviews itemId={record.id} />
        </div>
      </div>

      {/* The nearest few other items -------------------------------------- */}
      {also.length > 0 && (
        <section aria-labelledby="also-heading" className="mt-12">
          <h2
            id="also-heading"
            className="font-display mb-3 text-lg font-bold tracking-tight"
          >
            You might also like
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {also.map((other) => (
              <ShopItemCard
                key={other.id}
                record={other}
                inCart={cart[other.id] ?? 0}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
