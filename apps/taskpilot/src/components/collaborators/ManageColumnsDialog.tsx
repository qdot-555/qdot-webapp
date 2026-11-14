"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Columns3, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Column = { id: string; name: string; columnKind: string; position: number; mine: boolean; current: boolean };

const KIND_LABEL: Record<string, string> = { backlog: "To Do", active: "In progress", done: "Done" };

interface ManageColumnsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The collaboration's own board. */
  boardId: string;
  /** Who the columns are shared with, for the wording. */
  partnerName: string;
  /** After any change: refresh what shows the columns (status buttons, the board). */
  onChanged: () => void;
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

/**
 * The columns of one collaboration, for either of its two organizations. Anyone may add or
 * reorder; a column can be renamed or removed only by the organization that added it, and not
 * while the task is in it. Changes show on both sides at once (it is one shared board).
 */
export function ManageColumnsDialog({ open, onOpenChange, boardId, partnerName, onChanged }: ManageColumnsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && <ManageColumnsForm boardId={boardId} partnerName={partnerName} onChanged={onChanged} />}
      </DialogContent>
    </Dialog>
  );
}

function ManageColumnsForm({ boardId, partnerName, onChanged }: Omit<ManageColumnsDialogProps, "open" | "onOpenChange">) {
  const base = `/api/collaborations/board/${boardId}/columns`;
  const [columns, setColumns] = useState<Column[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);

  const apply = (list: Column[]) => {
    setColumns(list);
    setNames(Object.fromEntries(list.map((c) => [c.id, c.name])));
  };
  const reload = useCallback(async () => {
    const data = await send(base, "GET");
    apply(data.columns);
  }, [base]);

  useEffect(() => {
    const request = new AbortController();
    fetch(base, { credentials: "include", signal: request.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Could not load the columns");
        apply(data.columns);
      })
      .catch((err) => {
        if ((err as Error)?.name !== "AbortError") toast.error((err as Error).message);
      });
    return () => request.abort();
  }, [base]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      onChanged();
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
      await reload().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, by: -1 | 1) => {
    if (!columns) return;
    const next = [...columns];
    const [col] = next.splice(index, 1);
    next.splice(index + by, 0, col);
    void run(() => send(base, "PUT", { columnIds: next.map((c) => c.id) }), "Columns reordered");
  };
  const rename = (col: Column) => {
    const name = (names[col.id] ?? "").trim();
    if (!name || name === col.name) return;
    void run(() => send(`${base}/${col.id}`, "PATCH", { name }), `Renamed to "${name}"`);
  };
  const remove = (col: Column) => void run(() => send(`${base}/${col.id}`, "DELETE"), `Column "${col.name}" removed`);
  const add = () => {
    const name = newName.trim();
    if (!name) return;
    void run(async () => {
      await send(base, "POST", { name, columnKind: "active" });
      setNewName("");
    }, `Column "${name}" added`);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Columns3 className="h-5 w-5" />
          Columns shared with {partnerName}
        </DialogTitle>
        <DialogDescription>
          These columns belong to this collaboration only. Both organizations see them and can add more; a column
          can be renamed or removed only by the organization that added it.
        </DialogDescription>
      </DialogHeader>

      {columns === null ? (
        <p className="py-4 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto py-1" aria-label="Columns">
          {columns.map((col, i) => (
            <li key={col.id} className="flex items-center gap-1.5" data-testid="collaboration-column-row">
              <div className="flex flex-col">
                <button
                  type="button"
                  disabled={busy || i === 0}
                  onClick={() => move(i, -1)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-30"
                  aria-label={`Move ${col.name} left`}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busy || i === columns.length - 1}
                  onClick={() => move(i, 1)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted disabled:opacity-30"
                  aria-label={`Move ${col.name} right`}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
              {col.mine ? (
                <Input
                  value={names[col.id] ?? col.name}
                  maxLength={80}
                  disabled={busy}
                  onChange={(e) => setNames((prev) => ({ ...prev, [col.id]: e.target.value }))}
                  onBlur={() => rename(col)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      rename(col);
                    }
                  }}
                  className="h-8 text-sm"
                  aria-label={`Name of ${col.name}`}
                />
              ) : (
                <div className="flex h-8 min-w-0 flex-1 items-center rounded-md border border-dashed border-border px-3 text-sm">
                  <span className="truncate">{col.name}</span>
                </div>
              )}
              <span className="w-28 shrink-0 text-[11px] text-muted-foreground">
                {KIND_LABEL[col.columnKind] ?? col.columnKind}
                {col.current ? " · task here" : ""}
                {!col.mine ? (
                  <span className="block">Added by {partnerName}</span>
                ) : null}
              </span>
              {col.mine ? (
                <button
                  type="button"
                  disabled={busy || col.current}
                  onClick={() => remove(col)}
                  title={col.current ? "The task is in this column. Move it first." : `Remove ${col.name}`}
                  className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                  aria-label={`Remove ${col.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : (
                <span className="w-7" aria-hidden />
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-2 border-t border-border pt-3">
        <Input
          value={newName}
          maxLength={80}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="New column, e.g. Billing"
          className="h-8 text-sm"
          aria-label="New column name"
          disabled={busy || columns === null}
        />
        <Button type="button" size="sm" className="h-8 gap-1" onClick={add} disabled={busy || !newName.trim()}>
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>
    </>
  );
}
