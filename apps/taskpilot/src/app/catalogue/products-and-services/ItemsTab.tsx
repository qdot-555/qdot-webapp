"use client";

import { useMemo, useRef, useState } from "react";

import { ChevronLeft, ChevronRight, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import {
  goodsServiceFormDefaults,
  type GoodsServiceFormValues,
  type GoodsServiceRecord,
} from "@/lib/validations/goods-service";
import { deriveAmounts } from "@/lib/tax-rates";
import { isBuyable } from "@/app/marketplace/shop/cart-math";
import { DeleteConfirmDialog } from "@/components/credentials/DeleteConfirmDialog";
import { duplicateIds, nameTaken } from "./duplicates";
import { mediaOf } from "./media-utils";
import BulkEditDialog, { type BulkEditRow } from "./BulkEditDialog";
import GoodsServiceCard from "./GoodsServiceCard";
import GoodsServiceFormDialog from "./GoodsServiceFormDialog";
import GoodsServiceRow from "./GoodsServiceRow";
import GoodsServicesToolbar, { ALL_CATEGORIES } from "./GoodsServicesToolbar";
import MediaPreviewDialog from "./MediaPreviewDialog";
import StockDialog from "./StockDialog";
import { downloadCsv, itemsToCsv, itemsToTsv, parseItemsCsv } from "./items-csv";
import { useCanEdit } from "./permissions";
import LegacyImportBanner from "./LegacyImportBanner";
import {
  dismissLegacyItems,
  generateId,
  importLegacyItems,
  restoreItems,
  softDeleteItems,
  useItems,
  useItemsStatus,
  useLegacyItemsOffer,
  writeRecords,
} from "./items-store";

/** Rows per page, matching the reference's paged table. */
const PAGE_SIZE = 10;

/**
 * Load a stored record into the form. Records saved by earlier versions lack
 * the newer fields, so the defaults fill the gaps; `id`, `createdAt` and the
 * legacy single image are record-only and stay out of the form.
 */
function toFormValues(record: GoodsServiceRecord): GoodsServiceFormValues {
  const { id, createdAt, imageDataUrl, ...fields } = record;
  return { ...goodsServiceFormDefaults, ...fields, media: mediaOf(record) };
}

/** Descriptions are stored as HTML; searching should see the words only. */
function plainText(html: string | undefined) {
  return (html ?? "").replace(/<[^>]*>/g, " ");
}

/** Copy for the confirmation dialog, rendered by `DeleteConfirmDialog`. */
interface Confirmation {
  title: string;
  description: string;
  onConfirm: () => void;
}

interface ItemsTabProps {
  /** Categories to suggest in the item form — see `GoodsServicesClient`. */
  categoryOptions?: string[];
}

/** The catalogue itself: search, the grid or table of items, and the pager. */
export default function ItemsTab({ categoryOptions = [] }: ItemsTabProps = {}) {
  const records = useItems();
  const itemsStatus = useItemsStatus();
  const legacyOffer = useLegacyItemsOffer();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  /** Which item is being counted, and which way. Null when nothing is. */
  const [counting, setCounting] = useState<{
    id: string;
    kind: "in" | "out";
  } | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const canEdit = useCanEdit();
  // Keyed by record id rather than holding a copy of the media, so editing or
  // deleting an item while the gallery is open cannot leave it showing
  // attachments that no longer exist.
  const [preview, setPreview] = useState<{ id: string; index: number } | null>(null);

  const editing = editingId ? records.find((r) => r.id === editingId) ?? null : null;

  // Read from the live list rather than held: the item can be edited or deleted
  // while the dialog is open.
  const countingRecord = counting
    ? records.find((r) => r.id === counting.id) ?? null
    : null;

  const previewRecord = preview
    ? records.find((r) => r.id === preview.id) ?? null
    : null;
  const previewMedia = previewRecord ? mediaOf(previewRecord) : [];
  // The stored index can outlive the file it pointed at.
  const previewIndex = previewMedia.length
    ? Math.min(preview?.index ?? 0, previewMedia.length - 1)
    : 0;

  // Repeated names, so the same listing is not offered to buyers twice without
  // the seller knowing it happened.
  const duplicates = useMemo(() => duplicateIds(records), [records]);

  // Only the categories items actually carry: filtering by an empty one would
  // always come back with nothing.
  const categories = useMemo(
    () =>
      Array.from(
        new Set(records.map((r) => r.category?.trim()).filter((c): c is string => !!c))
      ).sort((a, b) => a.localeCompare(b)),
    [records]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (category !== ALL_CATEGORIES && (r.category ?? "") !== category) return false;
      if (!q) return true;
      return [r.item, r.category, r.hsn, r.barcode, plainText(r.description)]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [records, query, category]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  // Deleting or filtering can leave `page` past the end.
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  // A selection only means anything for rows still on screen.
  const selected = filtered.filter((r) => selectedIds.includes(r.id));
  const allVisibleSelected =
    visible.length > 0 && visible.every((r) => selectedIds.includes(r.id));

  const toggleOne = (id: string, on: boolean) =>
    setSelectedIds((prev) =>
      on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)
    );

  const toggleVisible = (on: boolean) =>
    setSelectedIds((prev) => {
      const ids = visible.map((r) => r.id);
      return on
        ? [...new Set([...prev, ...ids])]
        : prev.filter((x) => !ids.includes(x));
    });

  /** Write, then drop the selection since the rows it referred to have moved. */
  const commit = (next: GoodsServiceRecord[], message: string) => {
    if (writeRecords(next)) {
      toast.success(message);
      setSelectedIds([]);
    }
  };

  const upsert = (values: GoodsServiceFormValues) => {
    const isEdit = Boolean(editingId);
    const next = isEdit
      ? records.map((r) =>
          // Drop the pre-multi-media field; `values.media` is now authoritative.
          r.id === editingId ? { ...r, ...values, imageDataUrl: undefined } : r
        )
      : [
          ...records,
          { ...values, id: generateId(), createdAt: new Date().toISOString() },
        ];

    if (writeRecords(next)) {
      toast.success(isEdit ? "Item updated" : "Item added");
    }
    setEditingId(null);
  };

  /**
   * Put an item in the shop, or take it back out. Nothing else about it changes.
   *
   * Both buttons that call this are disabled on an item marked not for sale, so
   * promoting here can never claim a shelf the item would not actually reach.
   */
  const togglePromote = (record: GoodsServiceRecord) => {
    const promoting = !isBuyable(record);
    const next = records.map((r) =>
      r.id === record.id ? { ...r, showInOnlineStore: promoting } : r
    );
    if (!writeRecords(next)) return;

    if (promoting) {
      // The shop is a different app now, so the way to check how the listing
      // turned out is offered rather than left to be found.
      toast.success(`${record.item} is in the shop`, {
        action: {
          label: "View in shop",
          onClick: () => {
            window.location.href = `/marketplace/shop/${record.id}`;
          },
        },
      });
    } else {
      toast.success(`${record.item} is out of the shop`);
    }
  };

  const clone = (record: GoodsServiceRecord) => {
    const copy: GoodsServiceRecord = {
      ...record,
      id: generateId(),
      createdAt: new Date().toISOString(),
      item: `${record.item} (Copy)`,
    };
    // Sits next to the original rather than at the end of the list.
    const at = records.findIndex((r) => r.id === record.id);
    const next = [...records];
    next.splice(at + 1, 0, copy);
    if (writeRecords(next)) toast.success("Item cloned");
  };

  // --- Actions menu --------------------------------------------------------

  const applyBulkEdit = (rows: BulkEditRow[]) => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const next = records.map((r) => {
      const row = byId.get(r.id);
      if (!row) return r;
      const amounts = deriveAmounts(row.sellingPrice, "without", row.taxRate);
      return { ...r, ...row, ...(amounts ?? {}) };
    });
    setBulkEditOpen(false);
    commit(next, `Updated ${rows.length} item${rows.length === 1 ? "" : "s"}`);
  };

  /**
   * What an action from the Actions menu applies to: the ticked items when there
   * are any, otherwise everything the filters show. Ticking is a way to narrow an
   * action, never a precondition for reaching it.
   */
  const targets = () => (selected.length > 0 ? selected : filtered);

  const CSV_NAME = "products-and-services.csv";

  const download = () => {
    const rows = targets();
    if (rows.length === 0) {
      toast.error("Nothing to download");
      return;
    }
    downloadCsv(CSV_NAME, itemsToCsv(rows));
    toast.success(`Downloaded ${rows.length} item${rows.length === 1 ? "" : "s"}`);
  };

  /**
   * Sheets has no import-from-URL for a local list, so the items go to the
   * clipboard as TSV and a blank sheet opens ready to paste. If the clipboard
   * is blocked, fall back to the CSV file and let them use File → Import.
   */
  const exportToSheets = async () => {
    const rows = targets();
    if (rows.length === 0) {
      toast.error("Nothing to export");
      return;
    }

    let copied = true;
    try {
      await navigator.clipboard.writeText(itemsToTsv(rows));
    } catch {
      copied = false;
      downloadCsv(CSV_NAME, itemsToCsv(rows));
    }

    window.open("https://sheets.new", "_blank", "noopener,noreferrer");
    if (copied) {
      toast.success(
        `${rows.length} item${rows.length === 1 ? "" : "s"} copied — press Ctrl+V in the new sheet`
      );
    } else {
      toast.message("Clipboard blocked — use File → Import in the new sheet", {
        description: `${CSV_NAME} was downloaded instead.`,
      });
    }
  };

  const upload = async (file: File) => {
    const { items, errors } = parseItemsCsv(await file.text());

    if (items.length > 0) {
      const stamped = items.map((values) => ({
        ...values,
        id: generateId(),
        createdAt: new Date().toISOString(),
      }));
      if (writeRecords([...records, ...stamped])) {
        toast.success(`Added ${items.length} item${items.length === 1 ? "" : "s"}`);
        setPage(1);
      }
    }

    // Show the first few problems rather than one toast per bad row.
    errors.slice(0, 3).forEach((e) => toast.error(e));
    if (errors.length > 3) {
      toast.error(`…and ${errors.length - 3} more rows were skipped.`);
    }
    if (items.length === 0 && errors.length === 0) {
      toast.error("No rows found in that file");
    }
  };

  /**
   * Deleting moves items to the Deleted tab instead of removing them: a mistaken
   * delete is then a restore rather than typing the item in again. The toast
   * offers the same thing without leaving this tab.
   */
  const softDelete = (ids: string[]) => {
    if (!softDeleteItems(ids)) return;
    setSelectedIds([]);
    toast.success(`Deleted ${ids.length} item${ids.length === 1 ? "" : "s"}`, {
      action: { label: "Undo", onClick: () => restoreItems(ids) },
    });
  };

  /** Bulk Delete, and the per-item Delete, which is the same thing for one row. */
  const confirmDelete = (rows: GoodsServiceRecord[]) => {
    const ids = rows.map((r) => r.id);
    const many = ids.length !== 1;
    setConfirmation({
      title: many ? `Delete ${ids.length} items?` : "Delete this item?",
      description: many
        ? `${ids.length} items move to the Deleted tab. You can restore them there, or delete them permanently.`
        : `“${rows[0].item}” moves to the Deleted tab. You can restore it there, or delete it permanently.`,
      onConfirm: () => softDelete(ids),
    });
  };

  /**
   * Cleaning up after a stray clone or a re-import. The oldest of each name
   * stays, so the item a buyer may already have seen is the one that survives.
   */
  const confirmRemoveDuplicates = () => {
    const ids = duplicateIds(records);
    const many = ids.size !== 1;
    setConfirmation({
      title: many ? `Remove ${ids.size} duplicates?` : "Remove this duplicate?",
      description: `Items that repeat a name move to the Deleted tab, keeping the first of each${
        many ? ` — ${ids.size} items in all` : ""
      }. You can restore them from there.`,
      onConfirm: () => softDelete([...ids]),
    });
  };

  const openForEdit = (id: string) => {
    setEditingId(id);
    setDialogOpen(true);
  };

  const emptyState = itemsStatus === "idle" || itemsStatus === "loading" ? (
    <p className="text-sm text-muted-foreground">Loading the catalogue…</p>
  ) : itemsStatus === "error" ? (
    <p className="text-sm text-muted-foreground">
      The catalogue did not load. Refresh the page to try again.
    </p>
  ) : (
    <>
      <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-muted text-muted-foreground">
        <Package className="h-5 w-5" />
      </span>
      <p className="font-display text-base font-semibold">
        {records.length === 0 ? "No items yet" : "No items match your search"}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {records.length > 0
          ? "Try a different search term or category."
          : canEdit
            ? "Use “New Item” to create your first entry."
            : "Nobody has added anything to the catalogue yet."}
      </p>
    </>
  );

  return (
    <div className="space-y-5">
      {/* Items an earlier version kept in this browser: offered, never copied
          up unasked, since the workspace on screen may not be the one they
          belong to. */}
      {canEdit && legacyOffer && (
        <LegacyImportBanner
          message={`${legacyOffer.records.length} item${
            legacyOffer.records.length === 1 ? " is" : "s are"
          } saved only in this browser. Import them into ${
            legacyOffer.workspaceName || "this workspace"
          }?`}
          onImport={importLegacyItems}
          onDismiss={dismissLegacyItems}
        />
      )}

      {/* Toolbar panel ------------------------------------------------ */}
      <div className="space-y-3 rounded-2xl border bg-card p-3 shadow-elevation-1">
        <GoodsServicesToolbar
          query={query}
          onQueryChange={(q) => {
            setQuery(q);
            setPage(1);
          }}
          category={category}
          onCategoryChange={(c) => {
            setCategory(c);
            setPage(1);
          }}
          categories={categories}
          view={view}
          onViewChange={setView}
          onAdd={() => {
            setEditingId(null);
            setDialogOpen(true);
          }}
          selectedCount={selected.length}
          onBulkEdit={() => setBulkEditOpen(true)}
          onDownload={download}
          onUpload={() => uploadRef.current?.click()}
          onExportToSheets={exportToSheets}
          onBulkDelete={() => confirmDelete(targets())}
          onRemoveDuplicates={confirmRemoveDuplicates}
          duplicateCount={duplicates.size}
          hasItems={filtered.length > 0}
        />

        {/* Selection bar. The table has its own header tick box, so the
            select-all only appears here for the card grid. All of it is about
            the bulk actions, so a view-only account never sees it. */}
        {canEdit && filtered.length > 0 && (
          <div
            className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-xs transition-colors ${
              selected.length > 0
                ? "bg-primary/10 text-foreground"
                : "bg-muted/50 text-muted-foreground"
            }`}
          >
            {view === "grid" && (
              <Checkbox
                checked={allVisibleSelected}
                onCheckedChange={(state) => toggleVisible(state === true)}
                aria-label="Select all items on this page"
              />
            )}
            {selected.length === 0 ? (
              <span>
                Actions apply to all{" "}
                <span className="font-semibold tabular-nums">
                  {filtered.length}
                </span>{" "}
                shown — tick {view === "grid" ? "items" : "rows"} to narrow them
                down.
              </span>
            ) : (
              <>
                <span className="font-semibold tabular-nums">
                  {selected.length} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  Clear selection
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {view === "grid" ? (
        visible.length === 0 ? (
          <div className="grid place-items-center rounded-xl border border-dashed bg-card/50 py-20 text-center">
            {emptyState}
          </div>
        ) : (
          /* `items-start` matters: without it a grid row stretches every card
             to match the tallest, so opening one card's details would grow a
             blank gap in the ones beside it. */
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((r, idx) => (
              <GoodsServiceCard
                key={r.id}
                record={r}
                serialNumber={start + idx + 1}
                selected={selectedIds.includes(r.id)}
                onSelectedChange={(on) => toggleOne(r.id, on)}
                onEdit={() => openForEdit(r.id)}
                onClone={() => clone(r)}
                onDelete={() => confirmDelete([r])}
                onStock={(kind) => setCounting({ id: r.id, kind })}
                onPromote={() => togglePromote(r)}
                onPreview={(_media, index) => setPreview({ id: r.id, index })}
                duplicate={duplicates.has(r.id)}
              />
            ))}
          </div>
        )
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-elevation-2">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/60 [&_th]:tracking-[0.09em]">
                <TableRow className="border-b-2 hover:bg-transparent">
                  <TableHead className="w-10">
                    {canEdit && (
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={(state) => toggleVisible(state === true)}
                        aria-label="Select all rows on this page"
                        disabled={visible.length === 0}
                      />
                    )}
                  </TableHead>
                  <TableHead className="w-14 whitespace-nowrap">Sl. No</TableHead>
                  <TableHead className="w-20">Image</TableHead>
                  <TableHead className="min-w-56">Item</TableHead>
                  <TableHead className="w-32">Qty</TableHead>
                  <TableHead className="w-28">HSN</TableHead>
                  <TableHead className="w-32 text-right whitespace-nowrap">
                    Taxable value
                  </TableHead>
                  <TableHead className="w-32 text-right whitespace-nowrap">
                    Invoice value
                  </TableHead>
                  <TableHead className="w-28 text-right">Tax</TableHead>
                  <TableHead className="w-32 text-right">Total</TableHead>
                  <TableHead className="w-36 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={11} className="py-16 text-center">
                      {emptyState}
                    </TableCell>
                  </TableRow>
                ) : (
                  visible.map((r, idx) => (
                    <GoodsServiceRow
                      key={r.id}
                      record={r}
                      serialNumber={start + idx + 1}
                      media={mediaOf(r)}
                      selected={selectedIds.includes(r.id)}
                      onSelectedChange={(on) => toggleOne(r.id, on)}
                      onPreview={(index) => setPreview({ id: r.id, index })}
                      onEdit={() => openForEdit(r.id)}
                      onClone={() => clone(r)}
                      onDelete={() => confirmDelete([r])}
                      onStock={(kind) => setCounting({ id: r.id, kind })}
                      onPromote={() => togglePromote(r)}
                      duplicate={duplicates.has(r.id)}
                    />
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* Pager — mirrors the reference's page indicator and arrows. */}
      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-2.5 shadow-elevation-1">
          <p className="text-sm text-muted-foreground tabular-nums">
            Showing {start + 1}–{start + visible.length} of {filtered.length}
          </p>
          <div className="flex items-center gap-2">
            <span className="font-display rounded-lg bg-muted/60 px-2.5 py-1 text-sm font-semibold tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
              className="rounded-full"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Next page"
              disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}
              className="rounded-full"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Upload Items — the picker behind the Actions menu entry. */}
      <input
        ref={uploadRef}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        aria-label="Upload items CSV"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Clear it so picking the same file again still fires change.
          e.target.value = "";
          if (file) upload(file);
        }}
      />

      <DeleteConfirmDialog
        open={!!confirmation}
        onOpenChange={(o) => !o && setConfirmation(null)}
        title={confirmation?.title ?? ""}
        description={confirmation?.description ?? ""}
        onConfirm={() => {
          confirmation?.onConfirm();
          setConfirmation(null);
        }}
      />

      {/* Mounted only while open so it always opens on the current selection. */}
      {bulkEditOpen && (
        <BulkEditDialog
          open
          onOpenChange={setBulkEditOpen}
          records={targets()}
          onSave={applyBulkEdit}
        />
      )}

      <GoodsServiceFormDialog
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o);
          if (!o) setEditingId(null);
        }}
        onSubmit={upsert}
        initialValues={editing ? toFormValues(editing) : null}
        isNameTaken={(name) => nameTaken(records, name, editingId)}
        categoryOptions={categoryOptions}
      />

      {/* Mounted only while an item is being counted, so it opens on that
          item's own figure rather than resyncing to it. */}
      {countingRecord && counting && (
        <StockDialog
          record={countingRecord}
          kind={counting.kind}
          onOpenChange={(open) => !open && setCounting(null)}
        />
      )}

      <MediaPreviewDialog
        title={previewRecord?.item ?? ""}
        media={previewMedia}
        index={previewIndex}
        onIndexChange={(index) => setPreview((p) => (p ? { ...p, index } : p))}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}
