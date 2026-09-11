"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format-currency";
import { useTranslate } from "./locale-store";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import {
  activeFilterCount,
  categoryFacets,
  dealCount,
  EMPTY_FILTERS,
  parseBound,
  priceBounds,
  toggleCategory,
  typeCounts,
  type ShopFilters as Filters,
} from "./shop-filters";

interface ShopFiltersProps {
  /** Everything listed, so the counts beside each option are the real ones. */
  records: GoodsServiceRecord[];
  filters: Filters;
  onChange: (filters: Filters) => void;
}

/** One heading in the rail. */
function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-b py-3.5 last:border-b-0">
      <h3 className="mb-2 text-sm font-bold">{title}</h3>
      {children}
    </div>
  );
}

/** A checkbox row with the count of what it would leave, as a shop lists them. */
function Tick({
  id,
  label,
  count,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  count?: number;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <li>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center gap-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="h-4 w-4 shrink-0 accent-[var(--primary)]"
        />
        <span className={checked ? "font-semibold text-foreground" : ""}>
          {label}
        </span>
        {/* A space of its own, so the option is read out as "Services (1)"
            rather than as "Services(1)": two inline spans butted together are
            concatenated with nothing between them. */}
        {count !== undefined && " "}
        {count !== undefined && (
          <span className="text-xs text-muted-foreground tabular-nums">
            ({count})
          </span>
        )}
      </label>
    </li>
  );
}

/**
 * The rail a shop puts down the left of its results: department, price, deals.
 *
 * Each option carries the number of items it would leave, counted against the
 * other filters but not against its own group, so a buyer can see what a tick
 * costs them before they spend it.
 *
 * There is no rating filter, no delivery-speed filter and no in-stock filter,
 * because a record in this catalogue holds no rating, no courier and no stock
 * count. The rail only offers what the seller actually filled in.
 */
export default function ShopFilters({
  records,
  filters,
  onChange,
}: ShopFiltersProps) {
  const t = useTranslate();
  const categories = categoryFacets(records, filters);
  const types = typeCounts(records, filters);
  const deals = dealCount(records, filters);
  const bounds = priceBounds(records);
  const active = activeFilterCount(filters);

  /** Both boxes read as rupees; blank means that end is open. */
  const setBound = (key: "min" | "max", value: string) =>
    onChange({ ...filters, [key]: parseBound(value) });

  return (
    <aside aria-label={t("filters")} className="text-sm">
      <div className="flex items-center justify-between gap-2 pb-1">
        <h2 className="font-display text-base font-bold">{t("filters")}</h2>
        {active > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-muted-foreground"
            onClick={() =>
              // The search box is the buyer's own words, so clearing the rail
              // leaves it alone.
              onChange({ ...EMPTY_FILTERS, query: filters.query })
            }
          >
            <X className="h-3 w-3" aria-hidden />
            {t("clear")} ({active})
          </Button>
        )}
      </div>

      {/* Free delivery is not repeated here. It is true of everything, so it is
          neither a filter nor news twice: the bar above the page says it once. */}

      {categories.length > 1 && (
        <Group title={t("category")}>
          <ul>
            {categories.map((facet) => (
              <Tick
                key={facet.value}
                id={`filter-category-${facet.value}`}
                label={facet.value}
                count={facet.count}
                checked={facet.checked}
                onChange={() => onChange(toggleCategory(filters, facet.value))}
              />
            ))}
          </ul>
        </Group>
      )}

      {/* Products and services are priced and bought differently, so a buyer
          usually wants one or the other. Only worth asking when both exist. */}
      {types.product > 0 && types.service > 0 && (
        <Group title={t("type")}>
          <ul>
            {(
              [
                { value: "product", label: t("products"), count: types.product },
                { value: "service", label: t("services"), count: types.service },
              ] as const
            ).map((option) => (
              <Tick
                key={option.value}
                id={`filter-type-${option.value}`}
                label={option.label}
                count={option.count}
                checked={filters.type === option.value}
                onChange={() =>
                  onChange({
                    ...filters,
                    // Ticking the one already on means "no preference".
                    type: filters.type === option.value ? "all" : option.value,
                  })
                }
              />
            ))}
          </ul>
        </Group>
      )}

      {bounds && bounds.min !== bounds.max && (
        <Group title={t("price")}>
          <p className="mb-2 text-xs text-muted-foreground">
            {t("priceRangeIn", {
              min: formatCurrency(bounds.min),
              max: formatCurrency(bounds.max),
            })}
          </p>
          <div className="flex items-center gap-2">
            <Input
              // Typed rather than dragged: two boxes can be filled exactly, and
              // a slider on a phone is a fight for the last hundred rupees.
              value={filters.min ?? ""}
              onChange={(e) => setBound("min", e.target.value)}
              inputMode="numeric"
              placeholder={String(bounds.min)}
              aria-label={t("lowestPrice")}
              className="h-8 text-xs"
            />
            <span className="text-xs text-muted-foreground">{t("to")}</span>
            <Input
              value={filters.max ?? ""}
              onChange={(e) => setBound("max", e.target.value)}
              inputMode="numeric"
              placeholder={String(bounds.max)}
              aria-label={t("highestPrice")}
              className="h-8 text-xs"
            />
          </div>
        </Group>
      )}

      {deals > 0 && (
        <Group title={t("deals")}>
          <ul>
            <Tick
              id="filter-deals"
              label={t("discountedItems")}
              count={deals}
              checked={filters.dealsOnly}
              onChange={() =>
                onChange({ ...filters, dealsOnly: !filters.dealsOnly })
              }
            />
          </ul>
        </Group>
      )}
    </aside>
  );
}
