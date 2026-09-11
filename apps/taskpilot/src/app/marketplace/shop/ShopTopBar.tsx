"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Heart,
  MapPin,
  Package,
  ShoppingCart,
  Store,
  Truck,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import { buildCartLines, cartTotals, isBuyable } from "./cart-math";
import { useCart } from "./cart-store";
import { locationSummary } from "./delivery-location";
import DeliveryLocationDialog from "./DeliveryLocationDialog";
import { setLocale, useLocale, useTranslate } from "./locale-store";
import { useDeliveryLocation } from "./location-store";
import ShopSearch from "./ShopSearch";
import { LOCALE_NAMES, LOCALES, type Locale } from "./shop-locale";
import { useWishlist } from "./wishlist-store";

interface ShopTopBarProps {
  /** Who is signed in, for the greeting. Their first name is enough. */
  userName?: string;
  /** Whether this account may open the catalogue behind the shop. */
  canOpenCatalogue?: boolean;
}

/** "Purushothama C R" → "Purushothama", which is what a greeting wants. */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name.trim();
}

/**
 * A two-line button or link in the top row — the small grey label with the bold
 * line under it that every shop's bar is built out of.
 */
const CHROME =
  "shrink-0 rounded-md border border-transparent px-2 py-1 leading-tight transition-colors hover:border-border hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** A link in the second row: same shape, one place to change it. */
function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {children}
    </Link>
  );
}

/**
 * The bar across the top of the shop: where the order is going, what a buyer is
 * looking for, what language the shop speaks, the account, the orders, the cart.
 *
 * Laid out the way an Indian storefront lays it out, because that is the layout a
 * buyer here already knows — the location on the left where they look for it, the
 * search across the middle, the cart on the right with the count above it.
 *
 * Painted in the app's own colours rather than a shop's black-and-orange, so the
 * storefront reads as part of this product in both themes: a card surface, the
 * app's border, and the primary blue on the one control that submits.
 *
 * Everything on it leads somewhere real. The location is looked up, not typed in
 * for show; the greeting is the signed-in account; the count is the cart; the
 * language menu changes the shop's own words. There is no "Prime", no
 * "Bestsellers" and no "Today's Deals", because there is nothing behind them.
 *
 * Each thing appears once. The cart is the button on the right, the orders are
 * "Returns & Orders" beside it, and neither is repeated in the row below.
 */
export default function ShopTopBar({
  userName,
  canOpenCatalogue = false,
}: ShopTopBarProps) {
  const t = useTranslate();
  const locale = useLocale();
  const location = useDeliveryLocation();
  const items = useItems();
  const cart = useCart();
  const [pickingLocation, setPickingLocation] = useState(false);
  const saved = useWishlist().length;

  // Counted off what is still for sale, so the badge cannot outlive a delisted
  // item the way a raw quantity total would.
  const units = useMemo(
    () => cartTotals(buildCartLines(items.filter(isBuyable), cart)).units,
    [items, cart]
  );

  return (
    <div className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-elevation-2">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-3 py-2">
        <Link
          href="/marketplace/shop"
          className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1 font-display text-base font-extrabold tracking-tight transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Store className="h-5 w-5 text-primary" aria-hidden />
          {t("shop")}
        </Link>

        {/* The location, in the slot every shop here puts it in. Two lines: where
            it is going now, and the invitation to change it. */}
        <button
          type="button"
          onClick={() => setPickingLocation(true)}
          className={`${CHROME} flex min-w-0 items-end gap-1.5 text-left`}
        >
          <MapPin
            className="mb-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <span className="min-w-0">
            <span className="block truncate text-[0.6875rem] text-muted-foreground">
              {location
                ? `${t("deliveringTo")} ${locationSummary(location)}`
                : t("selectLocation")}
            </span>
            <span className="block truncate text-xs font-bold">
              {t("updateLocation")}
            </span>
          </span>
        </button>

        {/* The middle of the bar. Its own line on a phone, where a full-width box
            is easier to type in than a squeezed one. */}
        <ShopSearch className="order-last w-full min-w-0 basis-full lg:order-none lg:w-auto lg:flex-1 lg:basis-0" />

        {/* Until the search sits in the middle it is on its own line, so this is
            what pushes the account and the cart over to the right. */}
        <span className="flex-1 lg:hidden" />

        {/* Language. The flag is India's because these are the languages this
            shop's buyers read; the menu says what changes and what does not. */}
        <DropdownMenu>
          <DropdownMenuTrigger
            className={`${CHROME} flex items-center gap-1 py-1.5 text-sm font-bold`}
            aria-label={t("language")}
          >
            <span aria-hidden className="text-base leading-none">
              🇮🇳
            </span>
            {LOCALE_NAMES[locale].short}
            <ChevronDown className="h-3 w-3 text-muted-foreground" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>{t("language")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={locale}
              onValueChange={(value) => setLocale(value as Locale)}
            >
              {LOCALES.map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  <span className="font-medium">
                    {LOCALE_NAMES[option].native}
                  </span>
                  {option !== "en" && (
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      {LOCALE_NAMES[option].english}
                    </span>
                  )}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {t("languageNote")}
            </p>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* The greeting and what a buyer put aside, in the slot a shop keeps for
            "your things". The count is only drawn once there is one — a "0"
            beside a wishlist is an empty promise. */}
        <Link
          href="/marketplace/shop/wishlist"
          className={`${CHROME} hidden sm:block`}
        >
          <span className="block truncate text-[0.6875rem] text-muted-foreground">
            {userName
              ? t("helloName", { name: firstName(userName) })
              : t("savedForLater")}
          </span>
          <span className="flex items-center gap-1 text-xs font-bold">
            <Heart className="h-3.5 w-3.5" aria-hidden />
            {t("wishlist")}
            {saved > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[0.625rem] leading-4 font-bold text-primary-foreground tabular-nums">
                {saved}
              </span>
            )}
          </span>
        </Link>

        <Link
          href="/marketplace/shop/orders"
          className={`${CHROME} hidden sm:block`}
        >
          <span className="block text-[0.6875rem] text-muted-foreground">
            {t("returns")}
          </span>
          <span className="block text-xs font-bold">{t("andOrders")}</span>
        </Link>

        <Link
          href="/marketplace/shop/cart"
          className={`${CHROME} flex items-end gap-1`}
        >
          <span className="relative">
            <ShoppingCart className="h-6 w-6" aria-hidden />
            {/* Over the handle, the way a shop counts a cart. */}
            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 font-display text-sm font-extrabold text-primary tabular-nums">
              {units}
            </span>
          </span>
          <span className="text-xs font-bold">{t("cart")}</span>
        </Link>
      </div>

      {/* Second row: the two places there are to go that are not already above,
          and the one promise this shop can keep. */}
      <div className="flex items-center gap-1 overflow-x-auto border-t bg-muted/40 px-3 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <NavLink href="/marketplace/shop">
          <Store className="h-3.5 w-3.5" aria-hidden />
          {t("allItems")}
        </NavLink>
        {canOpenCatalogue && (
          <NavLink href="/catalogue/products-and-services">
            <Package className="h-3.5 w-3.5" aria-hidden />
            {t("manageCatalogue")}
          </NavLink>
        )}

        <span className="flex-1" />

        <span className="hidden shrink-0 items-center gap-1.5 pr-1 text-xs text-muted-foreground sm:flex">
          <Truck className="h-3.5 w-3.5" aria-hidden />
          {t("freeDeliveryAll")}
        </span>
      </div>

      <DeliveryLocationDialog
        open={pickingLocation}
        onOpenChange={setPickingLocation}
        current={location}
      />
    </div>
  );
}
