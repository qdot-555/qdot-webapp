"use client";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Barcode,
  Copy,
  Maximize2,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/format-currency";
import type { GoodsServiceRecord, MediaItem } from "@/lib/validations/goods-service";
import { isBuyable, shopStatusLabel } from "@/app/marketplace/shop/cart-math";
import { useCanEdit } from "./permissions";
import StockBadge from "./StockBadge";
import { tracksStock } from "./stock-store";

interface GoodsServiceRowProps {
  record: GoodsServiceRecord;
  serialNumber: number;
  media: MediaItem[];
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  onPreview: (index: number) => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
  /** Count something on or off this item's shelf. Products only. */
  onStock: (kind: "in" | "out") => void;
  /** Put this item in the shop, or take it back out. */
  onPromote: () => void;
  /** Another item earlier in the catalogue already goes by this name. */
  duplicate?: boolean;
}

/** Up to two initials, the way the reference labels each row. */
function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export default function GoodsServiceRow({
  record: r,
  serialNumber,
  media,
  selected,
  onSelectedChange,
  onPreview,
  onEdit,
  onClone,
  onDelete,
  onStock,
  onPromote,
  duplicate = false,
}: GoodsServiceRowProps) {
  const canEdit = useCanEdit();
  const promoted = isBuyable(r);
  // Promoting something marked not for sale would claim it reached the shop when
  // it did not, so that flag has to come off in the form first.
  const blocked = r.notForSale === true;

  return (
    <TableRow data-state={selected ? "selected" : undefined} className="group [&>td]:py-3.5">
      <TableCell>
        {/* Nothing to select for when the bulk actions are not on offer. */}
        {canEdit && (
          <Checkbox
            checked={selected}
            onCheckedChange={(state) => onSelectedChange(state === true)}
            aria-label={`Select ${r.item}`}
          />
        )}
      </TableCell>

      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
        {serialNumber}
      </TableCell>

      <TableCell>
        {media.length > 0 ? (
          <button
            type="button"
            onClick={() => onPreview(0)}
            title={
              media.length > 1
                ? `Click to preview ${media.length} files`
                : "Click to preview"
            }
            aria-label={`Preview ${media.length} file${
              media.length > 1 ? "s" : ""
            } for ${r.item}`}
            className="group/img relative h-11 w-11 overflow-hidden rounded-lg border bg-background p-0.5 transition-all hover:scale-105 hover:shadow-elevation-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {media[0].kind === "video" ? (
              <>
                <video
                  src={media[0].dataUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-full w-full rounded object-cover"
                />
                <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-lg bg-foreground/35 text-background">
                  <Play className="h-3.5 w-3.5 fill-current" />
                </span>
              </>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={media[0].dataUrl}
                alt={r.item}
                className="h-full w-full rounded object-contain"
              />
            )}
            <span className="absolute inset-0 grid place-items-center rounded-lg bg-foreground/55 opacity-0 transition-opacity group-hover/img:opacity-100">
              <Maximize2 className="h-3.5 w-3.5 text-background" />
            </span>
            {media.length > 1 && (
              <span className="font-display absolute -right-1 -bottom-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.625rem] leading-none font-bold text-primary-foreground tabular-nums">
                {media.length}
              </span>
            )}
          </button>
        ) : (
          <div className="grid h-11 w-11 place-items-center rounded-lg border border-dashed text-muted-foreground">
            <Package className="h-4 w-4" />
          </div>
        )}
      </TableCell>

      {/* Item — initials, name, then the type and barcode beneath it. */}
      <TableCell>
        <div className="flex items-center gap-3">
          <span className="font-display grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
            {initialsOf(r.item)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[0.9375rem] font-medium tracking-[-0.01em]">
              {r.item}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="capitalize">{r.type ?? "product"}</span>
              {r.barcode && (
                <>
                  <span className="font-mono tracking-tight">{r.barcode}</span>
                  <Barcode className="h-3.5 w-3.5" />
                </>
              )}
              {/* Otherwise there is no way to tell, from the catalogue, which
                  items a buyer can actually see in the shop. */}
              {promoted ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-400/15 dark:text-emerald-300">
                  <Store className="h-3 w-3" aria-hidden />
                  In shop
                </span>
              ) : (
                shopStatusLabel(r) && (
                  <span className="rounded-md border border-dashed px-1.5 py-0.5 text-[0.6875rem] font-medium">
                    {shopStatusLabel(r)}
                  </span>
                )
              )}
              {/* A repeat of a name buyers already see — flagged here, cleared
                  from Actions → Remove Duplicates. */}
              {duplicate && (
                <span
                  title="Another item already uses this name"
                  className="rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-amber-900 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-300"
                >
                  Duplicate
                </span>
              )}
            </p>
          </div>
        </div>
      </TableCell>

      {/* What is on hand, where the reference puts its Qty column. A service
          has no shelf, so the cell is empty rather than zero. */}
      <TableCell>
        <StockBadge record={r} />
      </TableCell>

      <TableCell>
        <span className="inline-flex rounded-md border bg-muted/70 px-2 py-0.5 font-mono text-xs tracking-tight">
          {r.hsn}
        </span>
      </TableCell>

      <TableCell className="font-display slashed-zero text-right text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums">
        {formatCurrency(r.taxableValue)}
      </TableCell>
      <TableCell className="font-display slashed-zero text-right text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums">
        {formatCurrency(r.invoiceValue)}
      </TableCell>
      <TableCell className="font-display slashed-zero text-right text-[0.9375rem] font-medium whitespace-nowrap text-muted-foreground tabular-nums">
        {formatCurrency(r.tax)}
      </TableCell>
      <TableCell className="font-display slashed-zero text-right text-base font-extrabold whitespace-nowrap tabular-nums">
        {formatCurrency(r.total)}
      </TableCell>

      {/* Actions — a labelled Edit button plus the overflow menu. Nothing at all
          on a view-only account, which is why the column can be empty. */}
      <TableCell className="text-right">
        <div className="flex items-center justify-end gap-1.5">
          {!canEdit && <span className="text-xs text-muted-foreground">—</span>}
          {canEdit && (
          <>
          {/* Whether a buyer ever sees this item, one click either way. */}
          <Button
            variant="ghost"
            size="sm"
            onClick={onPromote}
            disabled={blocked}
            title={
              blocked
                ? "Marked not for sale — clear that in Edit before promoting"
                : promoted
                  ? "Take it back out of the shop"
                  : "Put it in the Marketplace shop buyers browse"
            }
            className={
              promoted
                ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-400/15 dark:text-emerald-300 dark:hover:bg-emerald-400/25"
                : "bg-primary/10 text-primary hover:bg-primary/20"
            }
          >
            {promoted ? (
              <Store className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <Megaphone className="mr-1.5 h-3.5 w-3.5" />
            )}
            {promoted ? "Remove" : "Promote"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onEdit}
            className="bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-400/15 dark:text-amber-300 dark:hover:bg-amber-400/25"
          >
            <Pencil className="mr-1.5 h-3.5 w-3.5" />
            Edit
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`More actions for ${r.item}`}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/* Counting is only offered where there is something to count. */}
              {tracksStock(r) && (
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
      </TableCell>
    </TableRow>
  );
}
