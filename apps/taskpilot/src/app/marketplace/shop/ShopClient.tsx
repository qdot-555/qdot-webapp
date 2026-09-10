"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Package, ShoppingCart, SlidersHorizontal, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/format-currency";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import {
  buildCartLines,
  cartTotals,
  isBuyable,
  shopSortOptions,
  sortShopItems,
  type ShopSort,
} from "./cart-math";
import { useCart } from "./cart-store";
import CartPanel from "./CartPanel";
import { setShopFilters, useShopFilters } from "./filters-store";
import { useTranslate } from "./locale-store";
import type { PhraseKey } from "./shop-locale";
import ShopBanners from "./ShopBanners";
import { dealGroups } from "./shop-deals";
import { applyFilters, EMPTY_FILTERS, isFiltered } from "./shop-filters";
import ShopFilters from "./ShopFilters";
import ShopItemCard from "./ShopItemCard";

/** Fewer listed items than this and the grid alone is the better shop-front. */
const MIN_FOR_BANNERS = 8;

/** Each sort order's phrase, so the box reads in the buyer's language too. */
const SORT_LABELS: Record<ShopSort, PhraseKey> = {
  newest: "sortNewest",
  "price-asc": "sortPriceAsc",
  "price-desc": "sortPriceDesc",
  name: "sortName",
};

/** Only what the seller listed, so every count on the page agrees. */
function useListedItems() {
  const items = useItems();
  return useMemo(() => items.filter(isBuyable), [items]);
}

interface ShopClientProps {
  /**
   * Whether this account may open the catalogue. A buyer who cannot is not shown
   * a link that would only deny them.
   */
  canOpenCatalogue?: boolean;
}

/**
 * The storefront: filters down the left, the results in the middle, the cart down
 * the right — the arrangement a buyer already knows from every shop they use.
 *
 * The three columns appear as the screen earns them. A phone gets the grid, with
 * the filters behind a toggle and the cart on a bar at the bottom; a laptop adds
 * the rail; a wide screen adds the cart beside the grid.
 */
export default function ShopClient({
  canOpenCatalogue = true,
}: ShopClientProps = {}) {
  const t = useTranslate();
  const records = useListedItems();
  const cart = useCart();
  // Shared with the search box in the bar above, which is outside this page.
  const filters = useShopFilters();
  const [sort, setSort] = useState<ShopSort>("newest");
  /** The rail is folded away on a narrow screen until a buyer asks for it. */
  const [railOpen, setRailOpen] = useState(false);

  const query = filters.query.trim();
  const visible = useMemo(
    () => sortShopItems(applyFilters(records, filters), sort),
    [records, filters, sort]
  );

  const lines = useMemo(() => buildCartLines(records, cart), [records, cart]);
  const totals = cartTotals(lines);

  /** Categories for the banners, fullest first. */
  const groups = useMemo(() => dealGroups(records), [records]);

  /** Browsing rather than hunting: only then is the shop-front worth the space. */
  const browsing = !isFiltered(filters);

  /**
   * A shop-front is a way past a long list. With a handful of items the grid is
   * already the whole shop, and banners would only show the same things twice, so
   * below this many the page opens straight on the products.
   */
  const showBanners = browsing && records.length >= MIN_FOR_BANNERS;

  /** The one category ticked, when exactly one is — it names the grid. */
  const onlyCategory =
    filters.categories.length === 1 ? filters.categories[0] : null;

  /**
   * What the grid is showing, when that is worth a line of its own. Blank while a
   * buyer is simply browsing: "All items" above a count that already reads
   * "1–3 of 3 results" is the same sentence twice.
   */
  const heading = query
    ? t("resultsFor", { query: `“${query}”` })
    : (onlyCategory ?? "");

  const clearFilters = () => setShopFilters(EMPTY_FILTERS);

  /**
   * An empty shop is its own page, not a column inside the shop's.
   *
   * With nothing listed there is nothing to filter and nothing that could be in
   * the cart, so the rail and the cart panel would both be empty furniture —
   * and a message dropped into the grid would land in the 13rem filter column
   * and wrap three words to a line. The one thing worth reading gets the width
   * instead.
   */
  if (records.length === 0) {
    return (
      <div className="mx-auto max-w-[100rem] px-4 py-6 sm:px-6 lg:py-8">
        <h1 className="sr-only">{t("shop")}</h1>
        <div className="mx-auto max-w-lg rounded-xl border border-dashed bg-muted/20 p-8 text-center sm:p-10">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60 text-muted-foreground">
            <Store className="h-6 w-6 opacity-60" aria-hidden />
          </span>
          <p className="mt-4 text-base font-medium">{t("nothingListed")}</p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t("nothingListedHelp")}
          </p>
          {canOpenCatalogue && (
            <Button size="sm" className="mt-5 gap-1.5" asChild>
              <Link href="/catalogue/products-and-services">
                <Package className="h-4 w-4" aria-hidden />
                {t("openCatalogue")}
              </Link>
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mx-auto max-w-[100rem] px-4 py-6 sm:px-6 lg:py-8 ${
        // Room for the cart bar that sits over the bottom of small screens.
        totals.units > 0 ? "pb-24 xl:pb-8" : ""
      }`}
    >
      {/* The bar above this page says where you are, carries the search, the
          cart and the orders, and is the only place any of them appears. The
          page itself opens straight on what a buyer came for. */}
      <h1 className="sr-only">{t("shop")}</h1>

      {showBanners && (
        <ShopBanners
          groups={groups}
          records={records}
          onPickCategory={(category) =>
            setShopFilters({ ...EMPTY_FILTERS, categories: [category] })
          }
          onSort={setSort}
        />
      )}

      <div className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_18.5rem]">
        {/* Inline rather than in a drawer: on a phone the results move down
            instead of disappearing behind an overlay, so a buyer keeps the
            thing they are filtering in sight. */}
        <div
          className={`${railOpen ? "block" : "hidden"} rounded-xl border bg-card/70 px-3.5 pb-1 lg:sticky lg:top-[4.25rem] lg:block lg:border-0 lg:bg-transparent lg:px-0`}
        >
          <ShopFilters
            records={records}
            filters={filters}
            onChange={setShopFilters}
          />
        </div>

        <div className="min-w-0">
          {/* How many, and in what order — the bar a shop puts above its
              results. Both stay put when the grid is empty, so the way out
              of an over-narrow filter is where it was. */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-3">
            <div className="min-w-0">
              {/* Only when it says something the count does not: what was
                  searched for, or which department is showing. */}
              {heading && (
                <h2 className="font-display truncate text-lg font-bold">
                  {heading}
                </h2>
              )}
              <p className="text-sm text-muted-foreground tabular-nums">
                {visible.length > 0
                  ? t("resultsOf", {
                      shown: `1–${visible.length}`,
                      total: records.length,
                    })
                  : t("noResults")}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {/* On a laptop the rail is already down the side, so this only
                  has to exist where it is folded away. */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 lg:hidden"
                onClick={() => setRailOpen((open) => !open)}
                aria-expanded={railOpen}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
                {t("filters")}
              </Button>
              <span className="hidden text-sm text-muted-foreground sm:inline">
                {t("sortBy")}:
              </span>
              <Select
                value={sort}
                onValueChange={(v) => setSort(v as ShopSort)}
              >
                <SelectTrigger
                  className="h-9 w-44"
                  aria-label={t("sortItems")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {shopSortOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {t(SORT_LABELS[option.value])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-muted/20 p-10 text-center">
              <p className="text-sm text-muted-foreground">
                {t("nothingMatches", {
                  what: query ? `“${query}”` : t("thisFilter"),
                })}
                .
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={clearFilters}
              >
                {t("clearFilters")}
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {visible.map((record) => (
                <ShopItemCard
                  key={record.id}
                  record={record}
                  inCart={cart[record.id] ?? 0}
                />
              ))}
            </div>
          )}
        </div>

        {/* Beside the grid on a wide screen; below that it moves onto the bar at
            the bottom, so it is always one tap away. */}
        <div className="hidden xl:sticky xl:top-[4.25rem] xl:block">
          <CartPanel lines={lines} />
        </div>
      </div>

      {totals.units > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-2.5 shadow-elevation-3 backdrop-blur-sm xl:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                {t("unitsInCart", {
                  units: t(totals.units === 1 ? "unitCount" : "unitsCount", {
                    count: totals.units,
                  }),
                })}
              </p>
              <p className="font-display slashed-zero text-base font-extrabold tabular-nums">
                {formatCurrency(totals.total)}
              </p>
            </div>
            {/* Straight to the cart's own page rather than a drawer over the
                grid: it is the same place the buyer needs next either way, and
                one cart is easier to follow than two of them. */}
            <Button className="gap-1.5" asChild>
              <Link href="/marketplace/shop/cart">
                <ShoppingCart className="h-4 w-4" aria-hidden />
                {t("goToCart")}
              </Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
