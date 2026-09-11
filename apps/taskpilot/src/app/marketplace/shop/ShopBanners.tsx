"use client";

import { useRef } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Package } from "lucide-react";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { mediaOf } from "@/app/catalogue/products-and-services/media-utils";
import { sortShopItems, type ShopSort } from "./cart-math";
import { useTranslate } from "./locale-store";
import { productHref } from "./recommendations";
import { underPrice, type DealGroup } from "./shop-deals";

/** Backgrounds cycled through the banners, so a row of tiles is not one colour. */
const TINTS = [
  "from-amber-100 to-amber-50 dark:from-amber-950/50 dark:to-amber-900/20",
  "from-sky-100 to-sky-50 dark:from-sky-950/50 dark:to-sky-900/20",
  "from-rose-100 to-rose-50 dark:from-rose-950/50 dark:to-rose-900/20",
  "from-emerald-100 to-emerald-50 dark:from-emerald-950/50 dark:to-emerald-900/20",
  "from-violet-100 to-violet-50 dark:from-violet-950/50 dark:to-violet-900/20",
  "from-orange-100 to-orange-50 dark:from-orange-950/50 dark:to-orange-900/20",
];

/** How many banners the carousel carries, and how many cards sit beneath it. */
const BANNERS = 6;
const CARDS = 4;

/**
 * A banner price is a round figure, not an amount to be paid, so it is printed
 * the way a shop prints it — "Under ₹499", never "Under ₹499.00".
 */
function wholeRupees(value: number): string {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

/** Up to four pictures in a square, the way a shop's category card looks. */
function Collage({ images, label }: { images: string[]; label: string }) {
  if (images.length === 0) {
    return (
      <span className="grid aspect-square w-full place-items-center rounded-lg border border-dashed bg-background/60 text-muted-foreground">
        <Package className="h-6 w-6 opacity-60" aria-hidden />
      </span>
    );
  }
  return (
    <span className="grid aspect-square w-full grid-cols-2 grid-rows-2 gap-1 overflow-hidden rounded-lg">
      {images.slice(0, 4).map((src, i) => (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          key={`${src}-${i}`}
          src={src}
          alt=""
          aria-hidden
          loading="lazy"
          className={`h-full w-full bg-background/70 object-contain p-1 ${
            // One picture fills the square rather than sitting in a corner.
            images.length === 1 ? "col-span-2 row-span-2" : ""
          }`}
        />
      ))}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** The item's own picture, as a one-element list the collage can take. */
function firstImage(record: GoodsServiceRecord): string[] {
  const image = mediaOf(record).find((m) => m.kind === "image");
  return image ? [image.dataUrl] : [];
}

interface ShopBannersProps {
  /** Categories, fullest first, as `dealGroups()` worked them out. */
  groups: DealGroup[];
  /** Everything on offer, for the "lowest price" and "newest" cards. */
  records: GoodsServiceRecord[];
  onPickCategory: (category: string) => void;
  onSort: (sort: ShopSort) => void;
}

/**
 * The top of the storefront: a row of category banners a buyer can swipe
 * through, then four cards that open the shop at a useful angle — cheapest
 * first, newest first, or straight into a category.
 *
 * All of it is drawn from what the seller has actually listed, and the whole
 * block is hidden the moment a buyer searches or filters, so it never sits
 * between them and their results.
 */
export default function ShopBanners({
  groups,
  records,
  onPickCategory,
  onSort,
}: ShopBannersProps) {
  const t = useTranslate();
  const rail = useRef<HTMLDivElement>(null);

  const banners = groups.slice(0, BANNERS);
  /** Categories the banners did not use, so the cards below add something. */
  const spare = groups.slice(BANNERS, BANNERS + 2);

  const cheapest = sortShopItems(records, "price-asc").slice(0, 4);
  const newest = sortShopItems(records, "newest").slice(0, 4);

  const cards: {
    key: string;
    title: string;
    action: string;
    items: GoodsServiceRecord[];
    onOpen: () => void;
  }[] = [
    {
      key: "lowest",
      title: t("lowestPrices"),
      action: t("seeCheapest"),
      items: cheapest,
      onOpen: () => onSort("price-asc"),
    },
    {
      key: "newest",
      title: t("justAdded"),
      action: t("seeNewest"),
      items: newest,
      onOpen: () => onSort("newest"),
    },
    ...spare.map((group) => ({
      key: `category-${group.category}`,
      title: t("picksIn", { category: group.category }),
      action: t("seeAllCount", { count: group.records.length }),
      items: group.records.slice(0, 4),
      onOpen: () => onPickCategory(group.category),
    })),
  ].slice(0, CARDS);

  const scrollBy = (direction: 1 | -1) => {
    const node = rail.current;
    if (!node) return;
    node.scrollBy({ left: direction * node.clientWidth * 0.9, behavior: "smooth" });
  };

  return (
    <section aria-label={t("dealsAndCategories")} className="mb-6 space-y-4">
      {banners.length > 1 && (
        <div className="relative">
          <div
            ref={rail}
            className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {banners.map((group, i) => (
              <button
                key={group.category}
                type="button"
                onClick={() => onPickCategory(group.category)}
                className={`w-60 shrink-0 snap-start rounded-xl border bg-gradient-to-b p-4 text-left shadow-elevation-1 transition-shadow hover:shadow-elevation-3 sm:w-64 ${
                  TINTS[i % TINTS.length]
                }`}
              >
                <p className="font-display text-xl leading-tight font-extrabold">
                  {group.from === null
                    ? group.category
                    : t("underAmount", {
                        amount: wholeRupees(underPrice(group.from)),
                      })}
                </p>
                <p className="mt-0.5 mb-3 truncate text-sm font-medium text-foreground/70">
                  {group.from === null
                    ? t("toChooseFrom", { count: group.records.length })
                    : group.category}
                </p>
                <Collage
                  images={group.images}
                  label={t("itemsInCategory", {
                    count: group.records.length,
                    category: group.category,
                  })}
                />
                <p className="mt-3 text-xs font-semibold text-foreground/60">
                  {t("itemsShopNow", { count: group.records.length })}
                </p>
              </button>
            ))}
          </div>

          {/* Arrows for a mouse; the rail itself scrolls and swipes without them. */}
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            aria-label={t("previousDeals")}
            className="absolute top-1/2 -left-3 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border bg-background/95 shadow-elevation-2 hover:bg-muted sm:grid"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            aria-label={t("moreDeals")}
            className="absolute top-1/2 -right-3 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border bg-background/95 shadow-elevation-2 hover:bg-muted sm:grid"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.key}
            className="flex flex-col rounded-xl border bg-card p-3 shadow-elevation-1"
          >
            <h2 className="font-display mb-2 line-clamp-2 text-sm font-bold">
              {card.title}
            </h2>
            <div className="grid flex-1 grid-cols-2 gap-2">
              {card.items.map((record) => (
                <Link
                  key={record.id}
                  href={productHref(record.id)}
                  title={record.item}
                  className="group/tile rounded-lg border bg-background/60 p-1.5 transition-colors hover:border-primary/40"
                >
                  <Collage images={firstImage(record)} label={record.item} />
                  <span className="mt-1 line-clamp-1 block text-[0.6875rem] text-muted-foreground group-hover/tile:text-foreground">
                    {record.item}
                  </span>
                </Link>
              ))}
            </div>
            <button
              type="button"
              onClick={card.onOpen}
              className="mt-2 self-start text-xs font-semibold text-primary hover:underline"
            >
              {card.action}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
