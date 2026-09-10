"use client";

import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Images,
  MapPin,
  Megaphone,
  MoreHorizontal,
  Package,
  Pencil,
  Play,
  Store,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency } from "@/lib/format-currency";
import { unitLabel } from "@/lib/units";
import type { GoodsServiceRecord, MediaItem } from "@/lib/validations/goods-service";
import { isBuyable, shopStatusLabel } from "@/app/marketplace/shop/cart-math";
import { mediaOf } from "./media-utils";
import { useCanEdit } from "./permissions";
import {
  isService,
  serviceDurationLabel,
  serviceLocationLabel,
} from "./service-details";
import StockBadge from "./StockBadge";
import { tracksStock } from "./stock-store";

interface GoodsServiceCardProps {
  record: GoodsServiceRecord;
  serialNumber: number;
  /** Ticked for the bulk actions in the Actions menu. */
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
  /** Count something on or off this item's shelf. Products only. */
  onStock: (kind: "in" | "out") => void;
  /** Put this item in the shop, or take it back out. */
  onPromote: () => void;
  onPreview: (media: MediaItem[], index: number) => void;
  /** Another item earlier in the catalogue already goes by this name. */
  duplicate?: boolean;
}

/** One row of the card's spec sheet. */
interface Spec {
  label: string;
  value: string;
  /** Codes read better in a monospace face. */
  mono?: boolean;
}

/** Descriptions are stored as HTML; the card shows the words only. */
function plainText(html: string | undefined) {
  return (html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Catalogue-style card for one line item: media carousel on top, the total as
 * the headline figure, and the remaining values as a spec sheet.
 */
export default function GoodsServiceCard({
  record,
  serialNumber,
  selected,
  onSelectedChange,
  onEdit,
  onClone,
  onDelete,
  onStock,
  onPromote,
  onPreview,
  duplicate = false,
}: GoodsServiceCardProps) {
  const canEdit = useCanEdit();
  const media = mediaOf(record);
  const [index, setIndex] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Card state survives edits, so the index can outlive the file it pointed at.
  const safeIndex = media.length ? Math.min(index, media.length - 1) : 0;
  const active = media[safeIndex];
  const step = (delta: number) =>
    setIndex((safeIndex + delta + media.length) % media.length);

  const unit = record.primaryUnit?.trim();
  const unitName = unit ? unitLabel(unit) : null;
  const category = record.category?.trim();
  // Only worth a line when there is tax inside the figure above it.
  const taxAmount = Number(record.tax ?? "");

  // The two things a service is asked first. Both null on a product, which
  // answers neither by being a thing on a shelf.
  const duration = serviceDurationLabel(record);
  const where = serviceLocationLabel(record, "seller");
  // An item switched from service back to product keeps the answers it was given,
  // so every service line is asked of the type as well as of the field.
  const service = isService(record);

  const specs: Spec[] = [
    { label: "HSN", value: record.hsn, mono: true },
    { label: "Taxable value", value: formatCurrency(record.taxableValue) },
    { label: "Invoice value", value: formatCurrency(record.invoiceValue) },
    {
      // Older records carry no rate, so the label stays bare for them.
      label: record.taxRate ? `Tax (${record.taxRate}%)` : "Tax",
      value: formatCurrency(record.tax),
    },
    { label: "Total", value: formatCurrency(record.total) },
    // Everything below is optional in the form, so it only appears once filled.
    {
      label:
        record.sellingPriceTaxMode === "with"
          ? "Selling price (with tax)"
          : "Selling price",
      value: record.sellingPrice ? formatCurrency(record.sellingPrice) : "",
    },
    {
      label:
        record.purchasePriceTaxMode === "with"
          ? "Purchase price (with tax)"
          : "Purchase price",
      value: record.purchasePrice ? formatCurrency(record.purchasePrice) : "",
    },
    { label: "Unit", value: unit ? (unitName ? `${unit} ${unitName}` : unit) : "" },
    // Services only, and only the single-line answers: what's included and the
    // cancellation note are paragraphs, and a spec sheet is no place for one.
    { label: "Duration", value: duration ?? "" },
    { label: "Where", value: where ?? "" },
    { label: "Areas covered", value: (service && record.serviceArea?.trim()) || "" },
    {
      label: "Bookings taken",
      value: (service && record.serviceAvailability?.trim()) || "",
    },
    { label: "Category", value: record.category?.trim() ?? "" },
    { label: "Barcode", value: record.barcode?.trim() ?? "", mono: true },
    {
      label: "Discount",
      value:
        Number(record.discount) > 0
          ? record.discountMode === "amount"
            ? formatCurrency(record.discount)
            : `${record.discount}%`
          : "",
    },
  ].filter((s) => s.value !== "" && s.value !== "—");

  const summary = plainText(record.description);
  const shopStatus = shopStatusLabel(record);
  const promoted = isBuyable(record);
  // Promoting an item that is marked not for sale would say it went to the shop
  // when it did not, so that flag has to come off in the form first.
  const blocked = record.notForSale === true;

  return (
    <div
      className={`group/card flex flex-col overflow-hidden rounded-xl border bg-card shadow-elevation-1 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-elevation-3 ${
        selected ? "border-primary ring-2 ring-primary" : ""
      }`}
    >
      {/* Media ------------------------------------------------------------ */}
      {/* A plain white plate under the picture, the way a catalogue prints one:
          product photos come on white backgrounds, and a grey box behind them
          shows the join. */}
      <div className="relative aspect-[4/3] overflow-hidden bg-white dark:bg-muted/20">
        {/* The row number, quietly. It is the same fact as the table's Sl. No
            column, not a badge worth shouting — and it matches the tick box
            across the way instead of fighting it. */}
        <span className="absolute top-2 left-2 z-10 rounded-md bg-background/85 px-1.5 py-0.5 font-display text-[0.6875rem] font-bold text-muted-foreground shadow-elevation-1 backdrop-blur-sm tabular-nums">
          #{serialNumber}
        </span>

        {/* Selection — the bulk actions work in this view too, not just the
            table, so the tick box has to live on the card. It goes when there are
            no bulk actions to tick anything for. */}
        {canEdit && (
          <span className="absolute top-2 right-2 z-10 grid h-7 w-7 place-items-center rounded-md bg-background/85 shadow-elevation-1 backdrop-blur-sm">
            <Checkbox
              checked={selected}
              onCheckedChange={(state) => onSelectedChange(state === true)}
              aria-label={`Select ${record.item}`}
            />
          </span>
        )}

        {active ? (
          <button
            type="button"
            onClick={() => onPreview(media, safeIndex)}
            title="Click to preview"
            aria-label={`Preview media for ${record.item}`}
            className="h-full w-full cursor-zoom-in focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
          >
            {active.kind === "video" ? (
              <>
                <video
                  key={active.id}
                  src={active.dataUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
                <span className="pointer-events-none absolute inset-0 grid place-items-center">
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-foreground/55 text-background backdrop-blur-sm">
                    <Play className="h-5 w-5 fill-current" />
                  </span>
                </span>
              </>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={active.dataUrl}
                alt={record.item}
                className="h-full w-full object-contain p-2.5 transition-transform duration-300 group-hover/card:scale-[1.03]"
              />
            )}
          </button>
        ) : (
          /* Nothing attached — a labelled placeholder reads better than a
             blank square with a lone icon in it. */
          <div className="grid h-full w-full place-items-center bg-gradient-to-br from-muted/50 to-muted/10">
            <span className="flex flex-col items-center gap-2 text-muted-foreground">
              <span className="grid h-14 w-14 place-items-center rounded-2xl border border-dashed bg-background/60">
                <Package className="h-6 w-6 opacity-60" />
              </span>
              <span className="text-[0.6875rem] font-semibold tracking-wide uppercase">
                No image
              </span>
            </span>
          </div>
        )}

        {media.length > 1 && (
          <>
            {/* Extra-media count, mirroring the reference layout. */}
            <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-foreground/70 px-1.5 py-1 text-xs font-semibold text-background backdrop-blur-sm">
              <Images className="h-3.5 w-3.5" />
              <span className="tabular-nums">+{media.length - 1}</span>
            </span>

            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous media"
              className="absolute top-1/2 left-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-background/85 text-foreground opacity-0 shadow-elevation-2 transition-opacity hover:bg-background focus-visible:opacity-100 group-hover/card:opacity-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next media"
              className="absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-background/85 text-foreground opacity-0 shadow-elevation-2 transition-opacity hover:bg-background focus-visible:opacity-100 group-hover/card:opacity-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
              {media.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show media ${i + 1}`}
                  aria-current={i === safeIndex}
                  className={`h-1.5 rounded-full transition-all ${
                    i === safeIndex ? "w-4 bg-primary" : "w-1.5 bg-foreground/25"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Details ---------------------------------------------------------- */}
      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        <div className="space-y-1.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex rounded-md border bg-muted/70 px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">
              {record.type === "service" ? "Service" : "Product"}
            </span>
            {/* What is on hand, when the seller has counted it. */}
            <StockBadge record={record} />
            {/* Where this item stands with buyers. Without it there is no way to
                tell, from the catalogue, which items reach the shop. */}
            {promoted ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-emerald-900 uppercase dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-300">
                <Store className="h-3 w-3" aria-hidden />
                In shop
              </span>
            ) : (
              shopStatus && (
                <span className="inline-flex rounded-md border border-dashed px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">
                  {shopStatus}
                </span>
              )
            )}
            {/* A repeat of a name buyers already see, usually a stray clone or a
                second import. Flagged rather than removed — which copy to keep
                is the seller's call, from Actions → Remove Duplicates. */}
            {duplicate && (
              <span
                title="Another item already uses this name"
                className="inline-flex rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold tracking-wide text-amber-900 uppercase dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-300"
              >
                Duplicate
              </span>
            )}
          </span>
          <h3
            title={record.item}
            className="font-display line-clamp-2 text-base leading-snug font-bold"
          >
            {record.item}
          </h3>
          {summary && (
            <p
              title={summary}
              className="line-clamp-2 text-xs leading-relaxed text-muted-foreground"
            >
              {summary}
            </p>
          )}
        </div>

        {/* What a buyer asks first about a service, on the face of the card:
            how long it takes and whether someone comes to them. */}
        {(duration || where) && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] font-medium text-muted-foreground">
            {duration && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden />
                {duration}
              </span>
            )}
            {where && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" aria-hidden />
                {where}
              </span>
            )}
          </p>
        )}

        {/* The figure, and what it is a figure of. "Total" alone said nothing
            about the unit it is per, and the tax inside it was only findable by
            opening the details. */}
        <div>
          <p className="flex items-baseline gap-1.5">
            <span className="font-display slashed-zero text-xl leading-none font-extrabold tabular-nums">
              {formatCurrency(record.total)}
            </span>
            {unit && (
              <span className="truncate text-xs font-medium text-muted-foreground">
                per {unit}
              </span>
            )}
          </p>
          {taxAmount > 0 && (
            <p className="mt-1 text-[0.6875rem] text-muted-foreground tabular-nums">
              incl. {formatCurrency(record.tax)} tax
              {record.taxRate ? ` (${record.taxRate}%)` : ""}
            </p>
          )}
        </div>

        {/* The two codes a seller looks for on a catalogue card, on the face of
            it rather than behind the details toggle. */}
        {(category || record.hsn) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-muted-foreground">
            {category && (
              <span className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 font-medium">
                {category}
              </span>
            )}
            {record.hsn && (
              <span className="font-mono tracking-tight">HSN {record.hsn}</span>
            )}
          </p>
        )}

        <div className="mt-auto space-y-2 pt-0.5">
          {/* Promotion decides whether a buyer ever sees this item, so it gets a
              row of its own rather than a line in an overflow menu. */}
          {canEdit && (
            <Button
              type="button"
              onClick={onPromote}
              disabled={blocked}
              variant={promoted ? "outline" : "default"}
              className={`w-full ${
                promoted
                  ? "border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-400/40 dark:text-emerald-300 dark:hover:bg-emerald-400/10"
                  : ""
              }`}
              title={
                blocked
                  ? "Marked not for sale — clear that in Edit before promoting"
                  : promoted
                    ? "Take it back out of the shop"
                    : "Put it in the Marketplace shop buyers browse"
              }
            >
              {promoted ? (
                <Store className="mr-1.5 h-4 w-4" />
              ) : (
                <Megaphone className="mr-1.5 h-4 w-4" />
              )}
              {promoted ? "Remove from shop" : "Promote to shop"}
            </Button>
          )}

          {/* Specs stay collapsed so the grid reads as a clean catalogue. The
              toggle shares its row with the actions: three full-width buttons
              stacked up made a card that was mostly button. */}
          <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
            <div className="flex items-center gap-2">
              <CollapsibleTrigger className="group/details flex h-9 flex-1 items-center justify-between gap-1.5 rounded-lg bg-muted/60 px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              {detailsOpen ? "Hide details" : "View details"}
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]/details:rotate-180" />
            </CollapsibleTrigger>

            {/* A view-only account gets none of these. */}
            {canEdit && (
              <>
                <Button onClick={onEdit} className="flex-1">
                  <Pencil className="mr-1.5 h-4 w-4" />
                  Edit
                </Button>
                {/* The same four the table row offers, so it does not matter
                    which view the seller happens to be in. */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`More actions for ${record.item}`}
                      className="shrink-0"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {tracksStock(record) && (
                      <>
                        <DropdownMenuItem onSelect={() => onStock("in")}>
                          <ArrowDownToLine className="mr-2 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          Stock In
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onStock("out")}>
                          <ArrowUpFromLine className="mr-2 h-4 w-4 text-amber-600 dark:text-amber-400" />
                          Stock Out
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    <DropdownMenuItem onSelect={onClone}>
                      <Copy className="mr-2 h-4 w-4" />
                      Clone
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={onDelete}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>

            <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
            <dl
              aria-label={`Details of ${record.item}`}
              className="mt-2 overflow-hidden rounded-lg border text-sm"
            >
              {specs.map((s, i) => (
                <div
                  key={s.label}
                  className={`flex items-baseline justify-between gap-3 px-3 py-2 ${
                    i % 2 === 0 ? "bg-muted/40" : ""
                  }`}
                >
                  <dt className="text-muted-foreground">{s.label}</dt>
                  <dd
                    className={`text-right font-semibold tabular-nums ${
                      s.mono
                        ? "font-mono text-xs tracking-tight"
                        : "font-display slashed-zero"
                    }`}
                  >
                    {s.value}
                  </dd>
                </div>
              ))}
            </dl>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </div>
    </div>
  );
}
