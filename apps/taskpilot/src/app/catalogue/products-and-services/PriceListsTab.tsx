"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Pencil, Plus, Search, Tag, Trash, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeleteConfirmDialog } from "@/components/credentials/DeleteConfirmDialog";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { unitAmounts } from "@/app/marketplace/shop/cart-math";
import {
  adjustedPrice,
  nameExists,
  priceListRule,
  usePriceLists,
  writePriceLists,
  type PriceList,
} from "./collections-store";
import { generateId, useItems } from "./items-store";
import { useCanEdit } from "./permissions";
import TabPanel, { TabEmpty } from "./TabPanel";

/** What the form holds: a price list without the fields storage adds. */
type Draft = Pick<PriceList, "name" | "direction" | "mode" | "value">;

/** An item with a price to adjust, which is all a price list can act on. */
interface PricedItem {
  record: GoodsServiceRecord;
  base: number;
}

const EMPTY_DRAFT: Draft = {
  name: "",
  direction: "increase",
  mode: "percentage",
  value: "",
};

const NUMBER = /^[0-9]+(\.[0-9]{1,2})?$/;

/** Two buttons where a dropdown would do, so the choice is visible unopened. */
function Toggle<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (next: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        className="flex items-center gap-0.5 rounded-lg border bg-muted/50 p-0.5"
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={value === option.value}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              value === option.value
                ? "bg-card text-foreground shadow-elevation-1"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The add and edit forms are the same fields, so a saved list is edited in them. */
function PriceListForm({
  draft,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  draft: Draft;
  onChange: (next: Draft) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
}) {
  // Two of these can be on screen at once — the add form and one open edit.
  const scope = onCancel ? "edit" : "new";
  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-xl border bg-muted/30 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="min-w-44 flex-1">
        <label
          htmlFor={`price-list-name-${scope}`}
          className="mb-1.5 block text-xs font-semibold text-muted-foreground"
        >
          Price list
        </label>
        <Input
          id={`price-list-name-${scope}`}
          autoFocus
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
          placeholder="Wholesale"
          maxLength={60}
        />
      </div>

      <Toggle
        label="Adjustment"
        value={draft.direction}
        onChange={(direction) => onChange({ ...draft, direction })}
        options={[
          { value: "increase", label: "Increase" },
          { value: "decrease", label: "Decrease" },
        ]}
      />

      <Toggle
        label="By"
        value={draft.mode}
        onChange={(mode) => onChange({ ...draft, mode })}
        options={[
          { value: "percentage", label: "Percentage" },
          { value: "amount", label: "Amount" },
        ]}
      />

      <div className="w-28">
        <label
          htmlFor={`price-list-value-${scope}`}
          className="mb-1.5 block text-xs font-semibold text-muted-foreground"
        >
          {draft.mode === "percentage" ? "Percent" : "Rupees"}
        </label>
        <Input
          id={`price-list-value-${scope}`}
          value={draft.value}
          onChange={(e) => onChange({ ...draft, value: e.target.value })}
          inputMode="decimal"
          placeholder="10"
        />
      </div>

      <Button type="submit" className="shrink-0">
        {!onCancel && <Plus className="mr-2 h-4 w-4" />}
        {submitLabel}
      </Button>
      {onCancel && (
        <Button type="button" variant="ghost" onClick={onCancel} className="shrink-0">
          Cancel
        </Button>
      )}
    </form>
  );
}

/**
 * Price lists: one named rule off the selling price — a wholesale rate, a
 * seasonal cut. The prices are worked out and shown rather than written back to
 * the items, so the catalogue keeps one selling price and a list stays a view
 * of it.
 */
export default function PriceListsTab() {
  const records = useItems();
  const lists = usePriceLists();
  const canEdit = useCanEdit();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
  /** Which list's prices are on screen; one at a time keeps the tab readable. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PriceList | null>(null);

  // Only priced items have anything to adjust; the rest would show a blank row.
  const priced = useMemo(() => {
    const rows: PricedItem[] = [];
    for (const record of records) {
      const base = unitAmounts(record)?.total;
      if (typeof base === "number") rows.push({ record, base });
    }
    return rows;
  }, [records]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lists;
    return lists.filter((l) =>
      `${l.name} ${priceListRule(l)}`.toLowerCase().includes(q)
    );
  }, [lists, query]);

  /** Shared checks, so adding and editing reject the same things. */
  const invalid = (values: Draft, exceptId?: string) => {
    if (!values.name.trim()) return "Give the price list a name";
    if (nameExists(lists, values.name, exceptId)) {
      return `“${values.name.trim()}” is already a price list`;
    }
    if (!NUMBER.test(values.value.trim())) {
      return "Enter a valid number (up to 2 decimals)";
    }
    return null;
  };

  const add = () => {
    const problem = invalid(draft);
    if (problem) {
      toast.error(problem);
      return;
    }
    const list: PriceList = {
      ...draft,
      name: draft.name.trim(),
      value: draft.value.trim(),
      id: generateId(),
      createdAt: new Date().toISOString(),
    };
    if (writePriceLists([...lists, list])) {
      setDraft(EMPTY_DRAFT);
      setAdding(false);
      // Opened on its prices, which is the point of having made it.
      setOpenId(list.id);
      toast.success(`Added “${list.name}”`);
    }
  };

  const saveEdit = (list: PriceList) => {
    const problem = invalid(editDraft, list.id);
    if (problem) {
      toast.error(problem);
      return;
    }
    const next = lists.map((l) =>
      l.id === list.id
        ? {
            ...l,
            ...editDraft,
            name: editDraft.name.trim(),
            value: editDraft.value.trim(),
          }
        : l
    );
    if (writePriceLists(next)) {
      setEditingId(null);
      toast.success("Price list updated");
    }
  };

  return (
    <TabPanel
      title="Price Lists"
      hint="A named rule off your selling prices, for a customer or a season. Your items keep the price you gave them."
      action={
        canEdit && (
          <Button
            onClick={() => {
              setAdding((open) => !open);
              setDraft(EMPTY_DRAFT);
            }}
            aria-expanded={adding}
          >
            {adding ? <X className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}
            {adding ? "Cancel" : "Add Price List"}
          </Button>
        )
      }
    >
      {adding && canEdit && (
        <PriceListForm
          draft={draft}
          onChange={setDraft}
          onSubmit={add}
          submitLabel="Add"
        />
      )}

      {lists.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search price lists"
            placeholder="Search price list"
            className="pl-9"
          />
        </div>
      )}

      {lists.length === 0 ? (
        <TabEmpty
          icon={Tag}
          title="No price lists yet"
          hint={
            canEdit
              ? "Name a rule — say 10% below selling price — and every priced item gets a list price."
              : "Nobody has set up a price list yet."
          }
        />
      ) : visible.length === 0 ? (
        <TabEmpty
          icon={Search}
          title="No price lists match your search"
          hint="Try a shorter search term."
        />
      ) : (
        <ul className="space-y-3">
          {visible.map((list) => {
            const open = openId === list.id;
            return (
              <li key={list.id} className="overflow-hidden rounded-xl border bg-card">
                <div className="flex flex-wrap items-center gap-2 p-3">
                  <span className="font-display font-semibold">{list.name}</span>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    {priceListRule(list)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {priced.length} priced item{priced.length === 1 ? "" : "s"}
                  </span>

                  <div className="ml-auto flex items-center gap-1">
                    {/* Reading the prices is fine for anyone let in; changing the
                        rule is not. */}
                    {canEdit && (
                      <>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit price list ${list.name}`}
                          onClick={() => {
                            setEditingId(list.id);
                            setEditDraft({
                              name: list.name,
                              direction: list.direction,
                              mode: list.mode,
                              value: list.value,
                            });
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete price list ${list.name}`}
                          onClick={() => setPendingDelete(list)}
                          className="hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-expanded={open}
                      aria-label={`${open ? "Hide" : "View"} prices for ${list.name}`}
                      onClick={() => setOpenId(open ? null : list.id)}
                      className="gap-1.5"
                    >
                      {open ? "Hide prices" : "View prices"}
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
                      />
                    </Button>
                  </div>
                </div>

                {editingId === list.id && (
                  <div className="border-t p-3">
                    <PriceListForm
                      draft={editDraft}
                      onChange={setEditDraft}
                      onSubmit={() => saveEdit(list)}
                      onCancel={() => setEditingId(null)}
                      submitLabel="Save changes"
                    />
                  </div>
                )}

                {open &&
                  (priced.length === 0 ? (
                    <p className="border-t px-3 py-4 text-sm text-muted-foreground">
                      Put a selling price on an item and its list price shows up here.
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto border-t">
                      <Table>
                        <TableHeader className="bg-muted/60">
                          <TableRow className="hover:bg-transparent">
                            <TableHead>Item</TableHead>
                            <TableHead className="w-36 text-right">
                              Selling price
                            </TableHead>
                            <TableHead className="w-36 text-right">List price</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {priced.map(({ record, base }) => {
                            const next = adjustedPrice(base, list);
                            return (
                              <TableRow key={record.id}>
                                <TableCell className="font-medium">
                                  {record.item}
                                </TableCell>
                                <TableCell className="text-right tabular-nums text-muted-foreground">
                                  ₹{base.toFixed(2)}
                                </TableCell>
                                <TableCell
                                  className="text-right font-semibold tabular-nums"
                                  aria-label={`${list.name} price for ${record.item}`}
                                >
                                  {next === null ? "—" : `₹${next.toFixed(2)}`}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  ))}
              </li>
            );
          })}
        </ul>
      )}

      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={pendingDelete ? `Delete “${pendingDelete.name}”?` : ""}
        description="Only the rule goes. Your items and their selling prices are untouched."
        onConfirm={() => {
          if (pendingDelete) {
            writePriceLists(lists.filter((l) => l.id !== pendingDelete.id));
            toast.success(`Deleted “${pendingDelete.name}”`);
          }
          setPendingDelete(null);
        }}
      />
    </TabPanel>
  );
}
