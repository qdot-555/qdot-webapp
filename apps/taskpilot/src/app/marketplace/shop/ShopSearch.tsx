"use client";

import { useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useItems } from "@/app/catalogue/products-and-services/items-store";
import { isBuyable } from "./cart-math";
import { setShopFilters, useShopFilters } from "./filters-store";
import { useTranslate } from "./locale-store";
import { categoryFacets, EMPTY_FILTERS } from "./shop-filters";

/** Where the results are. Enter from anywhere else in the shop comes back here. */
const RESULTS_HREF = "/marketplace/shop";

/** The "every department" row of the box on the left of the search. */
const ALL_DEPARTMENTS = "__all__";

/**
 * The search box in the middle of the shop's bar: department, words, button.
 *
 * The oldest control a shop has, in the place every shop puts it. The department
 * box and the words narrow the same grid the rail narrows, so all three write to
 * one store rather than each keeping a copy.
 *
 * The grid filters as the buyer types, so on the results page the button has
 * nothing left to submit. From the cart or an item's page it has: Enter and the
 * button both take the buyer back to the grid, which is where the answer is.
 *
 * Renders nothing when the seller has listed nothing — an empty shop has nothing
 * to search, and an empty box that can only ever say "no results" is worse than
 * no box.
 */
export default function ShopSearch({ className }: { className?: string }) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const items = useItems();
  const filters = useShopFilters();

  const records = useMemo(() => items.filter(isBuyable), [items]);

  /** Every department the seller filed something under. */
  const departments = useMemo(
    () => categoryFacets(records, EMPTY_FILTERS).map((facet) => facet.value),
    [records]
  );

  /** The one department picked, when exactly one is. */
  const onlyCategory =
    filters.categories.length === 1 ? filters.categories[0] : null;

  if (records.length === 0) return null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pathname !== RESULTS_HREF) router.push(RESULTS_HREF);
  }

  return (
    <form
      role="search"
      onSubmit={submit}
      className={cn(
        "flex min-w-0 items-stretch overflow-hidden rounded-lg bg-background ring-1 ring-border focus-within:ring-2 focus-within:ring-ring",
        className
      )}
    >
      {departments.length > 1 && (
        <Select
          value={onlyCategory ?? ALL_DEPARTMENTS}
          onValueChange={(value) =>
            setShopFilters({
              ...filters,
              categories: value === ALL_DEPARTMENTS ? [] : [value],
            })
          }
        >
          <SelectTrigger
            className="hidden w-28 rounded-none border-0 border-r bg-muted/70 text-xs shadow-none focus-visible:ring-0 sm:flex"
            aria-label={t("category")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_DEPARTMENTS}>{t("allCategories")}</SelectItem>
            {departments.map((department) => (
              <SelectItem key={department} value={department}>
                {department}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <div className="relative min-w-0 flex-1">
        <Input
          value={filters.query}
          onChange={(e) => setShopFilters({ ...filters, query: e.target.value })}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchItems")}
          className="rounded-none border-0 bg-transparent pr-9 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {filters.query && (
          <button
            type="button"
            onClick={() => setShopFilters({ ...filters, query: "" })}
            aria-label={t("clearSearch")}
            className="absolute top-1/2 right-1 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>

      <button
        type="submit"
        aria-label={t("search")}
        className="grid w-11 shrink-0 place-items-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
      >
        <Search className="h-4 w-4" aria-hidden />
      </button>
    </form>
  );
}
