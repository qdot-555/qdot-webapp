"use client";

import { useMemo, useState } from "react";
import { Check, Pencil, Plus, Search, Tags, Trash, X } from "lucide-react";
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
import { useCategories, writeCategories, type Category } from "./collections-store";
import { generateId, useItems, writeRecords } from "./items-store";
import { useCanEdit } from "./permissions";
import TabPanel, { TabEmpty } from "./TabPanel";

/**
 * One line of the table: a category, its note, and how many items carry it.
 *
 * `id` is null for a category that only exists because an item names it — those
 * are listed too, since to the seller they are just as real as the added ones.
 */
interface Row {
  id: string | null;
  name: string;
  description: string;
  count: number;
}

/** What the add form and the inline edit both hold. */
interface Draft {
  name: string;
  description: string;
}

const EMPTY_DRAFT: Draft = { name: "", description: "" };

/** Categories, and what carries them. */
export default function CategoriesTab() {
  const records = useItems();
  const categories = useCategories();
  const canEdit = useCanEdit();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** Keyed by the name the row had when the edit started. */
  const [editing, setEditing] = useState<(Draft & { key: string }) | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);

  const rows = useMemo<Row[]>(() => {
    const counts = new Map<string, number>();
    for (const record of records) {
      const name = record.category?.trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    const added = categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description ?? "",
      count: counts.get(c.name) ?? 0,
    }));
    const declared = new Set(categories.map((c) => c.name.trim().toLowerCase()));
    const inUseOnly = [...counts.entries()]
      .filter(([name]) => !declared.has(name.toLowerCase()))
      .map(([name, count]) => ({ id: null, name, description: "", count }));

    return [...added, ...inUseOnly].sort((a, b) => a.name.localeCompare(b.name));
  }, [records, categories]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      `${row.name} ${row.description}`.toLowerCase().includes(q)
    );
  }, [rows, query]);

  /** Whether some other row already goes by this name, ignoring case. */
  const taken = (name: string, exceptName?: string) =>
    rows.some(
      (r) => r.name !== exceptName && r.name.toLowerCase() === name.trim().toLowerCase()
    );

  const add = () => {
    const name = draft.name.trim();
    if (!name) return;
    if (taken(name)) {
      toast.message(`“${name}” is already a category`);
      return;
    }
    const category: Category = {
      id: generateId(),
      name,
      description: draft.description.trim(),
      createdAt: new Date().toISOString(),
    };
    if (writeCategories([...categories, category])) {
      setDraft(EMPTY_DRAFT);
      setAdding(false);
      toast.success(`Added “${name}”`);
    }
  };

  /**
   * Saving an edit. A rename has to move the items over too, or they end up on a
   * name nobody sees; a category the items invented becomes a real one, since the
   * seller has now given it a note of its own.
   */
  const saveEdit = (row: Row) => {
    if (!editing) return;
    const name = editing.name.trim();
    const description = editing.description.trim();
    if (!name) return;
    if (taken(name, row.name)) {
      toast.message(`“${name}” is already a category`);
      return;
    }

    const next: Category[] = row.id
      ? categories.map((c) => (c.id === row.id ? { ...c, name, description } : c))
      : [
          ...categories,
          { id: generateId(), name, description, createdAt: new Date().toISOString() },
        ];
    if (!writeCategories(next)) return;

    if (row.count > 0 && name !== row.name) {
      const moved = records.map((r) =>
        r.category?.trim() === row.name ? { ...r, category: name } : r
      );
      if (!writeRecords(moved)) return;
    }
    setEditing(null);
    toast.success(name === row.name ? "Category updated" : `Renamed to “${name}”`);
  };

  /** The category goes; the items keep everything except the label. */
  const remove = (row: Row) => {
    if (row.id) writeCategories(categories.filter((c) => c.id !== row.id));
    if (row.count > 0) {
      writeRecords(
        records.map((r) => (r.category?.trim() === row.name ? { ...r, category: "" } : r))
      );
    }
    toast.success(`Deleted “${row.name}”`);
  };

  return (
    <TabPanel
      title="Categories"
      hint="Group items by the kind of thing they are. Categories filter the Items tab and are suggested while adding an item."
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
            {adding ? "Cancel" : "Add Category"}
          </Button>
        )
      }
    >
      {/* Revealed by the button rather than always on screen, so the tab opens on
          the categories themselves. */}
      {adding && canEdit && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border bg-muted/30 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <div className="min-w-48 flex-1">
            <label
              htmlFor="new-category-name"
              className="mb-1.5 block text-xs font-semibold text-muted-foreground"
            >
              Category
            </label>
            <Input
              id="new-category-name"
              autoFocus
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Pipes"
              maxLength={60}
            />
          </div>
          <div className="min-w-56 flex-[2]">
            <label
              htmlFor="new-category-description"
              className="mb-1.5 block text-xs font-semibold text-muted-foreground"
            >
              Description <span className="font-normal">(optional)</span>
            </label>
            <Input
              id="new-category-description"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="What belongs in this category"
              maxLength={200}
            />
          </div>
          <Button type="submit" disabled={!draft.name.trim()} className="shrink-0">
            <Plus className="mr-2 h-4 w-4" />
            Add
          </Button>
        </form>
      )}

      {rows.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search categories"
            placeholder="Search category"
            className="pl-9"
          />
        </div>
      )}

      {rows.length === 0 ? (
        <TabEmpty
          icon={Tags}
          title="No categories yet"
          hint={
            canEdit
              ? "Add one above, or set a category while adding an item and it will show up here."
              : "Nobody has added a category yet."
          }
        />
      ) : visible.length === 0 ? (
        <TabEmpty
          icon={Search}
          title="No categories match your search"
          hint="Try a shorter search term."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader className="bg-muted/60">
              <TableRow className="hover:bg-transparent">
                <TableHead className="min-w-40">Category</TableHead>
                <TableHead className="min-w-56">Description</TableHead>
                <TableHead className="w-20 text-right">Items</TableHead>
                <TableHead className="w-28 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((row) => {
                const isEditing = editing?.key === row.name;
                if (isEditing) {
                  return (
                    <TableRow key={row.name} className="hover:bg-transparent">
                      <TableCell colSpan={4}>
                        <form
                          className="flex flex-wrap items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveEdit(row);
                          }}
                        >
                          <Input
                            autoFocus
                            value={editing.name}
                            onChange={(e) =>
                              setEditing({ ...editing, name: e.target.value })
                            }
                            aria-label={`Rename ${row.name}`}
                            maxLength={60}
                            className="h-8 w-40"
                          />
                          <Input
                            value={editing.description}
                            onChange={(e) =>
                              setEditing({ ...editing, description: e.target.value })
                            }
                            aria-label={`Description for ${row.name}`}
                            placeholder="Description (optional)"
                            maxLength={200}
                            className="h-8 min-w-48 flex-1"
                          />
                          <Button type="submit" size="icon" className="h-8 w-8">
                            <Check className="h-4 w-4" />
                            <span className="sr-only">Save category</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() => setEditing(null)}
                          >
                            <X className="h-4 w-4" />
                            <span className="sr-only">Cancel edit</span>
                          </Button>
                        </form>
                      </TableCell>
                    </TableRow>
                  );
                }
                return (
                  <TableRow key={row.name}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.description || "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {row.count}
                    </TableCell>
                    <TableCell className="text-right">
                      {canEdit ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit category ${row.name}`}
                            onClick={() =>
                              setEditing({
                                key: row.name,
                                name: row.name,
                                description: row.description,
                              })
                            }
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete category ${row.name}`}
                            onClick={() => setPendingDelete(row)}
                            className="hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={pendingDelete ? `Delete “${pendingDelete.name}”?` : ""}
        // Said plainly, because deleting a category sounds like it might take the
        // items with it, and it does not.
        description={
          pendingDelete?.count
            ? `The category is removed from ${pendingDelete.count} item${
                pendingDelete.count === 1 ? "" : "s"
              }. The items themselves stay in your catalogue.`
            : "No items use this category, so nothing else changes."
        }
        onConfirm={() => {
          if (pendingDelete) remove(pendingDelete);
          setPendingDelete(null);
        }}
      />
    </TabPanel>
  );
}
