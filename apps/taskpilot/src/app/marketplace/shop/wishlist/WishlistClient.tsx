"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight, Heart, ShoppingCart, Store, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import { isBuyable, unitAmounts } from "../cart-math";
import { setQuantity } from "../cart-store";
import ItemRating from "../ItemRating";
import { useTranslate } from "../locale-store";
import PriceTag from "../PriceTag";
import { productHref } from "../recommendations";
import { removeWish, useWishlist } from "../wishlist-store";

/**
 * The items a buyer put down without deciding on, in the order they saved them.
 *
 * Only things still for sale are listed. A saved id whose item the seller has
 * since delisted or repriced away is left in storage but not drawn here, because
 * a row a buyer cannot act on is worse than a shorter list.
 *
 * Each row does the two things a wishlist is for: move it into the cart, or take
 * it off the list. Nothing here is bought, and nothing is held for the buyer —
 * saving something reserves nothing, which is why the page says so once.
 */
export default function WishlistClient() {
  const t = useTranslate();
  const items = useItems();
  const saved = useWishlist();
  const hydrated = useHydrated();

  /** Saved rows paired with the record behind them, newest first. */
  const rows = useMemo(() => {
    const listed = new Map<string, GoodsServiceRecord>(
      items.filter(isBuyable).map((record) => [record.id, record])
    );
    return saved
      .map((entry) => listed.get(entry.itemId))
      .filter((record): record is GoodsServiceRecord => !!record);
  }, [items, saved]);

  function moveToCart(record: GoodsServiceRecord) {
    setQuantity(record.id, 1);
    removeWish(record.id);
    toast.success(t("addedToCart", { item: record.item }));
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link href="/marketplace/shop" className="hover:text-foreground">
              {t("shop")}
            </Link>
          </li>
          <li aria-hidden className="flex items-center">
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </li>
          <li aria-current="page" className="text-foreground">
            {t("wishlist")}
          </li>
        </ol>
      </nav>

      <header className="mb-5 flex items-center gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20">
          <Heart className="h-5 w-5 text-primary" aria-hidden />
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {t("wishlist")}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {/* Blank until the browser's own list is read, so the count cannot
                say "0 saved" for a moment and then correct itself. */}
            {hydrated ? t("savedCount", { count: rows.length }) : ""}
          </p>
        </div>
      </header>

      {hydrated && rows.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 p-10 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60 text-muted-foreground">
            <Heart className="h-6 w-6 opacity-60" aria-hidden />
          </span>
          <p className="mt-4 text-sm font-medium">{t("wishlistEmpty")}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            {t("wishlistEmptyHelp")}
          </p>
          <Button size="sm" className="mt-4 gap-1.5" asChild>
            <Link href="/marketplace/shop">
              <Store className="h-4 w-4" aria-hidden />
              {t("browseShop")}
            </Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((record) => {
            const cover = mediaOf(record)[0];
            const unit = unitAmounts(record);
            return (
              <li key={record.id} className="flex items-start gap-3.5 p-3.5">
                <Link
                  href={productHref(record.id)}
                  aria-label={t("viewNamed", { item: record.item })}
                  className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border bg-white dark:bg-muted/20"
                >
                  {cover && cover.kind !== "video" ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={cover.dataUrl}
                      alt={record.item}
                      className="h-full w-full object-contain p-1.5"
                    />
                  ) : (
                    <Store
                      className="h-5 w-5 text-muted-foreground opacity-60"
                      aria-hidden
                    />
                  )}
                </Link>

                <div className="min-w-0 flex-1">
                  <h2 className="text-sm leading-snug font-medium">
                    <Link
                      href={productHref(record.id)}
                      className="line-clamp-2 hover:text-primary"
                    >
                      {record.item}
                    </Link>
                  </h2>
                  <ItemRating itemId={record.id} className="mt-1" />
                  <div className="mt-1">
                    {unit ? (
                      <PriceTag amount={unit.total} />
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        {t("priceOnRequest")}
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {unit && (
                      <Button
                        type="button"
                        size="sm"
                        className="gap-1.5 rounded-full"
                        onClick={() => moveToCart(record)}
                      >
                        <ShoppingCart className="h-3.5 w-3.5" aria-hidden />
                        {t("moveToCart")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        removeWish(record.id);
                        toast.success(
                          t("removedFromWishlist", { item: record.item })
                        );
                      }}
                      aria-label={t("removeFromWishlist", { item: record.item })}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      {t("remove")}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
