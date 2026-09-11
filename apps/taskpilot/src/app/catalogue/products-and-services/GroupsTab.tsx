"use client";

import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { DeleteConfirmDialog } from "@/components/credentials/DeleteConfirmDialog";
import { nameExists, useGroups, writeGroups, type Group } from "./collections-store";
import { generateId, useItems } from "./items-store";
import { useCanEdit } from "./permissions";
import TabPanel, { TabEmpty } from "./TabPanel";

/** What the add form and the inline edit both hold. */
interface Draft {
  name: string;
  description: string;
}

const EMPTY_DRAFT: Draft = { name: "", description: "" };

/**
 * Groups: a named bundle of items, for a set that is quoted, listed or reordered
 * together. Membership is ticked in place — a dialog for a few checkboxes would
 * be one more thing to open and close.
 */
export default function GroupsTab() {
  const records = useItems();
  const groups = useGroups();
  const canEdit = useCanEdit();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);
  const [pendingDelete, setPendingDelete] = useState<Group | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) =>
      `${g.name} ${g.description ?? ""}`.toLowerCase().includes(q)
    );
  }, [groups, query]);

  /** Members, resolved against the catalogue so deleted items simply drop out. */
  const membersOf = (group: Group) =>
    records.filter((r) => group.itemIds.includes(r.id));

  const add = () => {
    const name = draft.name.trim();
    if (!name) return;
    if (nameExists(groups, name)) {
      toast.message(`“${name}” is already a group`);
      return;
    }
    const group: Group = {
      id: generateId(),
      name,
      description: draft.description.trim(),
      itemIds: [],
      createdAt: new Date().toISOString(),
    };
    if (writeGroups([...groups, group])) {
      setDraft(EMPTY_DRAFT);
      setAdding(false);
      // Opened straight away, since a group with nothing in it is not much use.
      setOpenId(group.id);
      toast.success(`Added “${name}”`);
    }
  };

  const saveEdit = (group: Group) => {
    const name = editDraft.name.trim();
    if (!name) return;
    if (nameExists(groups, name, group.id)) {
      toast.message(`“${name}” is already a group`);
      return;
    }
    const next = groups.map((g) =>
      g.id === group.id
        ? { ...g, name, description: editDraft.description.trim() }
        : g
    );
    if (writeGroups(next)) {
      setEditingId(null);
      toast.success(name === group.name ? "Group updated" : `Renamed to “${name}”`);
    }
  };

  const toggleMember = (group: Group, itemId: string, on: boolean) => {
    const itemIds = on
      ? [...new Set([...group.itemIds, itemId])]
      : group.itemIds.filter((id) => id !== itemId);
    writeGroups(groups.map((g) => (g.id === group.id ? { ...g, itemIds } : g)));
  };

  return (
    <TabPanel
      title="Groups"
      hint="Bundle items that belong together. A group is a shortcut to a set of items — the items stay in the catalogue on their own."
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
            {adding ? "Cancel" : "Add Group"}
          </Button>
        )
      }
    >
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
              htmlFor="new-group-name"
              className="mb-1.5 block text-xs font-semibold text-muted-foreground"
            >
              Group
            </label>
            <Input
              id="new-group-name"
              autoFocus
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Starter kit"
              maxLength={60}
            />
          </div>
          <div className="min-w-56 flex-[2]">
            <label
              htmlFor="new-group-description"
              className="mb-1.5 block text-xs font-semibold text-muted-foreground"
            >
              Description <span className="font-normal">(optional)</span>
            </label>
            <Input
              id="new-group-description"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="What this group is for"
              maxLength={200}
            />
          </div>
          <Button type="submit" disabled={!draft.name.trim()} className="shrink-0">
            <Plus className="mr-2 h-4 w-4" />
            Add
          </Button>
        </form>
      )}

      {groups.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search groups"
            placeholder="Search group"
            className="pl-9"
          />
        </div>
      )}

      {groups.length === 0 ? (
        <TabEmpty
          icon={Layers}
          title="No groups yet"
          hint={
            canEdit
              ? "Add a group above, then tick the items that belong in it."
              : "Nobody has bundled any items into a group yet."
          }
        />
      ) : visible.length === 0 ? (
        <TabEmpty
          icon={Search}
          title="No groups match your search"
          hint="Try a shorter search term."
        />
      ) : (
        <ul className="space-y-3">
          {visible.map((group) => {
            const members = membersOf(group);
            const open = openId === group.id;
            return (
              <li key={group.id} className="rounded-xl border bg-card">
                <div className="flex flex-wrap items-center gap-2 p-3">
                  {editingId === group.id ? (
                    <form
                      className="flex flex-1 flex-wrap items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveEdit(group);
                      }}
                    >
                      <Input
                        autoFocus
                        value={editDraft.name}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, name: e.target.value })
                        }
                        aria-label={`Rename ${group.name}`}
                        maxLength={60}
                        className="h-8 w-40"
                      />
                      <Input
                        value={editDraft.description}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, description: e.target.value })
                        }
                        aria-label={`Description for ${group.name}`}
                        placeholder="Description (optional)"
                        maxLength={200}
                        className="h-8 min-w-48 flex-1"
                      />
                      <Button type="submit" size="icon" className="h-8 w-8">
                        <Check className="h-4 w-4" />
                        <span className="sr-only">Save group</span>
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => setEditingId(null)}
                      >
                        <X className="h-4 w-4" />
                        <span className="sr-only">Cancel edit</span>
                      </Button>
                    </form>
                  ) : (
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-semibold">{group.name}</span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                          {members.length} item{members.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      {group.description && (
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {group.description}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Nothing here a viewer could use: renaming, deleting and
                      ticking members are all changes. The chips below still say
                      what is in the group. */}
                  {canEdit && (
                    <div className="ml-auto flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit group ${group.name}`}
                        onClick={() => {
                          setEditingId(group.id);
                          setEditDraft({
                            name: group.name,
                            description: group.description ?? "",
                          });
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete group ${group.name}`}
                        onClick={() => setPendingDelete(group)}
                        className="hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-expanded={open}
                        onClick={() => setOpenId(open ? null : group.id)}
                        className="gap-1.5"
                      >
                        {open ? "Done" : "Choose items"}
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
                        />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Closed, the group shows what is in it; open, what could be. */}
                {open ? (
                  records.length === 0 ? (
                    <p className="border-t px-3 py-4 text-sm text-muted-foreground">
                      Add some items first — there is nothing to put in a group yet.
                    </p>
                  ) : (
                    <ul className="max-h-72 space-y-1 overflow-y-auto border-t p-3">
                      {records.map((record) => (
                        <li key={record.id}>
                          <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60">
                            <Checkbox
                              checked={group.itemIds.includes(record.id)}
                              onCheckedChange={(state) =>
                                toggleMember(group, record.id, state === true)
                              }
                              aria-label={`${record.item} in ${group.name}`}
                            />
                            <span className="min-w-0 flex-1 truncate">{record.item}</span>
                            {record.category && (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {record.category}
                              </span>
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )
                ) : (
                  members.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5 border-t px-3 py-2.5">
                      {members.map((record) => (
                        <li
                          key={record.id}
                          className="rounded-full bg-muted px-2.5 py-1 text-xs"
                        >
                          {record.item}
                        </li>
                      ))}
                    </ul>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={pendingDelete ? `Delete “${pendingDelete.name}”?` : ""}
        description="The group goes; every item in it stays in your catalogue."
        onConfirm={() => {
          if (pendingDelete) {
            writeGroups(groups.filter((g) => g.id !== pendingDelete.id));
            toast.success(`Deleted “${pendingDelete.name}”`);
          }
          setPendingDelete(null);
        }}
      />
    </TabPanel>
  );
}
