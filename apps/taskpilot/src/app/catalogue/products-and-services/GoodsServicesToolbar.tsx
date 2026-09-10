"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CopyX,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Sheet,
  Trash,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCanEdit } from "./permissions";

/** Sentinel for "no category filter" — Radix Select cannot hold an empty value. */
export const ALL_CATEGORIES = "__all__";

interface GoodsServicesToolbarProps {
  query: string;
  onQueryChange: (query: string) => void;
  category: string;
  onCategoryChange: (category: string) => void;
  /** Distinct categories across the stored items. */
  categories: string[];
  view: "grid" | "list";
  onViewChange: (view: "grid" | "list") => void;
  onAdd: () => void;
  /** How many items are ticked, which narrows what the actions apply to. */
  selectedCount: number;
  onBulkEdit: () => void;
  onDownload: () => void;
  onUpload: () => void;
  onExportToSheets: () => void;
  onBulkDelete: () => void;
  onRemoveDuplicates: () => void;
  /** How many items repeat a name another item already used. */
  duplicateCount: number;
  /** Disables the actions when the list is empty and there is nothing to act on. */
  hasItems: boolean;
}

/** Search, category filter, view toggle and the Actions menu. */
export default function GoodsServicesToolbar({
  query,
  onQueryChange,
  category,
  onCategoryChange,
  categories,
  view,
  onViewChange,
  onAdd,
  selectedCount,
  onBulkEdit,
  onDownload,
  onUpload,
  onExportToSheets,
  onBulkDelete,
  onRemoveDuplicates,
  duplicateCount,
  hasItems,
}: GoodsServicesToolbarProps) {
  // A view-only account keeps the search, the filter and the download; what goes
  // is everything that would write to the catalogue.
  const canEdit = useCanEdit();

  // Ticking rows narrows an action; with nothing ticked it applies to the whole
  // filtered list, so only an empty list disables anything. The count is here to
  // spell that out on the menu itself.
  const scope = selectedCount > 0 ? ` (${selectedCount})` : "";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-56 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          aria-label="Search items"
          placeholder="Search items, category, description, barcode..."
          className="pl-9"
        />
      </div>

      <Select value={category} onValueChange={onCategoryChange}>
        <SelectTrigger aria-label="Filter by category" className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_CATEGORIES}>All Categories</SelectItem>
          {categories.map((c) => (
            <SelectItem key={c} value={c}>
              {c}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* View toggle — grid shows the catalogue cards, list the columns. */}
      <div
        role="group"
        aria-label="View by"
        className="flex items-center gap-0.5 rounded-lg border bg-muted/50 p-0.5"
      >
        {(
          [
            ["grid", LayoutGrid, "Grid"],
            ["list", List, "List"],
          ] as const
        ).map(([mode, Icon, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => onViewChange(mode)}
            aria-pressed={view === mode}
            title={`${label} view`}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              view === mode
                ? "bg-card text-foreground shadow-elevation-1"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary">
            Actions
            <ChevronDown className="ml-2 h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {canEdit && (
            <DropdownMenuItem onSelect={onBulkEdit} disabled={!hasItems}>
              <Pencil className="mr-2 h-4 w-4" />
              Bulk Edit{scope}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onDownload} disabled={!hasItems}>
            <ArrowDown className="mr-2 h-4 w-4" />
            Download Items
          </DropdownMenuItem>
          {canEdit && (
            <DropdownMenuItem onSelect={onUpload}>
              <ArrowUp className="mr-2 h-4 w-4" />
              Upload Items
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onExportToSheets} disabled={!hasItems}>
            <Sheet className="mr-2 h-4 w-4" />
            Export to Google Sheets
          </DropdownMenuItem>
          {canEdit && (
            <>
              <DropdownMenuSeparator />
              {/* Cleaning up repeats after a stray clone or a second import. It
                  stays visible when there are none so the seller can check, and
                  says so rather than sitting there greyed out with no reason. */}
              <DropdownMenuItem
                onSelect={onRemoveDuplicates}
                disabled={duplicateCount === 0}
                className="text-destructive focus:text-destructive"
              >
                <CopyX className="mr-2 h-4 w-4" />
                {duplicateCount > 0
                  ? `Remove Duplicates (${duplicateCount})`
                  : "No Duplicates"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={onBulkDelete}
                disabled={!hasItems}
                className="text-destructive focus:text-destructive"
              >
                <Trash className="mr-2 h-4 w-4" />
                Bulk Delete{scope}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {canEdit && (
        <Button onClick={onAdd}>
          <Plus className="mr-2 h-4 w-4" />
          New Item
        </Button>
      )}
    </div>
  );
}
