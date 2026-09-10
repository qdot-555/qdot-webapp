"use client";

import Link from "next/link";
import {
  Check,
  Clock,
  Images,
  MapPin,
  Package,
  Play,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import {
  serviceDurationLabel,
  serviceLocationLabel,
} from "@/app/catalogue/products-and-services/service-details";
import { invoiceDiscount, unitAmounts } from "./cart-math";
import { setQuantity } from "./cart-store";
import ItemRating from "./ItemRating";
import { plainText } from "./item-text";
import { useTranslate } from "./locale-store";
import { deliveryEstimate } from "./orders";
import PriceTag from "./PriceTag";
import QuantityStepper from "./QuantityStepper";
import { productHref } from "./recommendations";
import WishlistButton from "./WishlistButton";

/** The cart's own page, which is where a buyer goes once something is in it. */
const CART_HREF = "/marketplace/shop/cart";

interface ShopItemCardProps {
  record: GoodsServiceRecord;
  /** Quantity already in the cart; zero when it is not in there yet. */
  inCart: number;
}

/**
 * One item as a buyer sees it in the grid: picture, what it costs per unit, and
 * the button that puts it in the cart.
 *
 * Laid out the way a shop's results page lays a card out — picture, department,
 * name, price, then when it arrives and the button — because that is the order a
 * buyer reads them in.
 *
 * What is *not* here is deliberate. There is no "500+ bought last month" and no
 * invented review count — a number made up to fill the gap would be the one thing
 * on the card a buyer could not trust. There is no struck-through M.R.P. either:
 * the seller's discount comes off the invoice they raise, not off the price here,
 * so it is stated as the fact it is rather than dressed up as a saving already
 * made. Stars appear only once a buyer who ordered the item has actually rated it,
 * and until then the row is simply absent. Everything else drawn below comes off
 * the seller's own record.
 *
 * The picture and the name open the item's own page, the way a listing does
 * anywhere else — the full details, the gallery and the suggestions live there.
 * "Add to cart" stays on the card so a buyer who already knows what they want
 * does not have to go through it.
 */
export default function ShopItemCard({ record, inCart }: ShopItemCardProps) {
  const t = useTranslate();
  const media = mediaOf(record);
  const cover = media[0];
  const unit = unitAmounts(record);
  const unitCode = record.primaryUnit?.trim();
  const summary = plainText(record.description);
  const href = productHref(record.id);
  const category = record.category?.trim();
  const isService = record.type === "service";
  // Both null on a product, which is understood from its picture and its price.
  const duration = serviceDurationLabel(record);
  const where = serviceLocationLabel(record);
  // Stated under the price, not taken off it — see `invoiceDiscount`.
  const discount = invoiceDiscount(record);
  /** The same four-day estimate the order confirmation gives, counted from now. */
  const arrives = deliveryEstimate(new Date().toISOString());

  function addToCart() {
    setQuantity(record.id, 1);
    // On a phone the cart is a tap away at the bottom of the screen rather than
    // beside the grid, so without this the button looks like it did nothing.
    toast.success(t("addedToCart", { item: record.item }));
  }

  return (
    <div className="group/card flex flex-col overflow-hidden rounded-xl border bg-card transition-shadow duration-200 hover:shadow-elevation-3">
      {/* Media ------------------------------------------------------------ */}
      <div className="relative aspect-square overflow-hidden bg-white dark:bg-muted/20">
        {inCart > 0 && (
          <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground shadow-elevation-1">
            <Check className="h-3 w-3" aria-hidden />
            {t("inCart")}
          </span>
        )}

        <Link
          href={href}
          aria-label={t("viewNamed", { item: record.item })}
          className="block h-full w-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
        >
          {cover ? (
            cover.kind === "video" ? (
              <>
                <video
                  src={cover.dataUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
                <span className="pointer-events-none absolute inset-0 grid place-items-center">
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-foreground/55 text-background backdrop-blur-sm">
                    <Play className="h-5 w-5 fill-current" aria-hidden />
                  </span>
                </span>
              </>
            ) : (
              /* Contained, not cropped: a shop photo is usually the whole
                 product on a plain background, and cropping cuts it off. */
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={cover.dataUrl}
                alt={record.item}
                className="h-full w-full object-contain p-3 transition-transform duration-300 group-hover/card:scale-[1.04]"
              />
            )
          ) : (
            /* A labelled placeholder reads better than a blank square. */
            <span className="grid h-full w-full place-items-center bg-gradient-to-br from-muted/50 to-muted/10">
              <span className="flex flex-col items-center gap-2 text-muted-foreground">
                <span className="grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60">
                  <Package className="h-6 w-6 opacity-60" aria-hidden />
                </span>
                <span className="text-[0.6875rem] font-semibold tracking-wide uppercase">
                  {t("noImage")}
                </span>
              </span>
            </span>
          )}
        </Link>

        {/* Over the picture, top right, where a shop puts it — near enough to
            the item to be about it, far enough from "Add to cart" not to be
            tapped instead of it. */}
        <WishlistButton
          itemId={record.id}
          itemName={record.item}
          className="absolute top-2 right-2 z-10"
        />

        {media.length > 1 && (
          <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-foreground/70 px-1.5 py-1 text-xs font-semibold text-background backdrop-blur-sm">
            <Images className="h-3.5 w-3.5" aria-hidden />
            <span className="tabular-nums">+{media.length - 1}</span>
          </span>
        )}
      </div>

      {/* Details ---------------------------------------------------------- */}
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        {/* The department the seller filed it under, in the slot a shop gives
            the brand. Services say so, since they are bought differently. */}
        {(category || isService) && (
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            {category && <span className="truncate">{category}</span>}
            {isService && (
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[0.625rem] tracking-wide uppercase">
                {t("service")}
              </span>
            )}
          </p>
        )}

        <h3 className="text-sm leading-snug font-medium">
          <Link
            href={href}
            title={record.item}
            className="line-clamp-2 transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none"
          >
            {record.item}
          </Link>
        </h3>

        {/* Nothing is drawn here until a buyer has rated it. */}
        <ItemRating itemId={record.id} />

        {summary && (
          <p
            title={summary}
            className="line-clamp-1 text-xs text-muted-foreground"
          >
            {summary}
          </p>
        )}

        {/* A service is chosen on how long it takes and whether someone comes to
            you, the way a product is chosen on its picture. */}
        {(duration || where) && (
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-muted-foreground">
            {duration && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden />
                {duration}
              </span>
            )}
            {where && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden />
                {where}
              </span>
            )}
          </p>
        )}

        {/* Price ---------------------------------------------------------- */}
        <div className="mt-1">
          {unit ? (
            <>
              <PriceTag
                amount={unit.total}
                per={unitCode ? t("perUnit", { unit: unitCode }) : undefined}
              />
              {unit.tax > 0 && (
                <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                  {t("inclTax", { amount: formatCurrency(unit.tax) })}
                </p>
              )}
              {/* What the seller said they would knock off when they invoice.
                  The second line is the whole reason this is not a "20% off"
                  badge: the price above already stands on its own, and the buyer
                  has to know this one is not in it. */}
              {discount && (
                <p className="mt-1 text-[0.6875rem] text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {t("discountOnInvoice", {
                      amount:
                        discount.mode === "amount"
                          ? formatCurrency(discount.value)
                          : `${discount.value}%`,
                    })}
                  </span>{" "}
                  {t("discountOnInvoiceHelp")}
                </p>
              )}
              {/* Free because there is no courier rate card to price it from —
                  the same thing the cart and the order say. Nothing is delivered
                  on a service, so it says nothing rather than something untrue. */}
              {!isService && arrives && (
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {t("freeDelivery")}
                  </span>{" "}
                  {arrives}
                </p>
              )}
            </>
          ) : (
            <span className="text-sm font-medium text-muted-foreground">
              {t("priceOnRequest")}
            </span>
          )}
        </div>

        {/* Actions ------------------------------------------------------- */}
        <div className="mt-auto pt-2.5">
          {!unit ? (
            /* Nothing to add up, so adding it would only put a ₹0.00 line in the
               cart. The buyer is told to ask instead. */
            <p className="rounded-lg border border-dashed px-3 py-2 text-center text-xs text-muted-foreground">
              {t("askForPrice")}
            </p>
          ) : inCart > 0 ? (
            <div className="space-y-2">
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
                  className="shrink-0 hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setQuantity(record.id, 0)}
                  aria-label={t("removeNamed", { item: record.item })}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </div>
              {/* Once something is in the cart the next thing a buyer wants is
                  the cart, and on a phone it is otherwise a scroll away. */}
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-1.5 rounded-full"
                asChild
              >
                <Link href={CART_HREF}>
                  <ShoppingCart className="h-3.5 w-3.5" aria-hidden />
                  {t("goToCart")}
                </Link>
              </Button>
            </div>
          ) : (
            /* Nothing chosen yet, so the card asks one thing. The quantity comes
               next, on the stepper this turns into. Rounded and in the app's own
               primary, so the one button a buyer is looking for is the same
               colour here as everywhere else in the product. */
            <Button
              type="button"
              className="w-full rounded-full font-semibold"
              onClick={addToCart}
              aria-label={t("addNamed", { item: record.item })}
            >
              {t("addToCart")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
