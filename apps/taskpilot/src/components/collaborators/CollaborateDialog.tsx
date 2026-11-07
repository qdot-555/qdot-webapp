"use client";

import { useState } from "react";
import { Handshake, Info, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export type CollaborationColumn = { name: string; columnKind: "backlog" | "active" | "done" };
type ColumnRow = CollaborationColumn & { key: string; keep: boolean };

const KIND_LABEL: Record<CollaborationColumn["columnKind"], string> = {
  backlog: "To Do",
  active: "In progress",
  done: "Done",
};

interface CollaborateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidateOrgs: Array<{ id: string; name: string }>;
  /** Partners you already share a board with: the task joins it, with its columns. */
  partnersWithBoard?: string[];
  defaultColumns: CollaborationColumn[];
  infoText: string;
  /** Continuing a stopped collaboration: same dialog, different wording. */
  mode?: "create" | "continue";
  onSubmit: (body: {
    targetOrgId: string;
    columns: CollaborationColumn[];
    onHold: boolean;
    waitingNote: string | null;
  }) => Promise<void>;
}

let keySeq = 0;
const nextKey = () => `col-${++keySeq}`;

/**
 * Starting a collaboration (design §5.1): the partner, the columns of its collaboration board
 * (the task's own columns as a checklist, plus new ones), and optionally on hold with a note.
 */
export function CollaborateDialog(props: CollaborateDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={props.open} onOpenChange={(next) => !submitting && props.onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted on open, so every opening starts from the task's own columns. */}
        {props.open && <CollaborateForm {...props} submitting={submitting} setSubmitting={setSubmitting} />}
      </DialogContent>
    </Dialog>
  );
}

function CollaborateForm({
  onOpenChange,
  candidateOrgs,
  partnersWithBoard = [],
  defaultColumns,
  infoText,
  mode = "create",
  onSubmit,
  submitting,
  setSubmitting,
}: CollaborateDialogProps & { submitting: boolean; setSubmitting: (v: boolean) => void }) {
  const [targetOrgId, setTargetOrgId] = useState("");
  const [rows, setRows] = useState<ColumnRow[]>(() => defaultColumns.map((c) => ({ ...c, key: nextKey(), keep: true })));
  const [newColumn, setNewColumn] = useState("");
  const [onHold, setOnHold] = useState(false);
  const [waitingNote, setWaitingNote] = useState("");

  const kept = rows.filter((r) => r.keep && r.name.trim());
  const hasTodo = kept.some((r) => r.columnKind === "backlog");
  // A partner you already share a board with: its columns are the partnership's, not chosen here.
  const joinsBoard = Boolean(targetOrgId) && partnersWithBoard.includes(targetOrgId);
  const partnerName = candidateOrgs.find((o) => o.id === targetOrgId)?.name ?? "this collaborator";
  const canSubmit = Boolean(targetOrgId) && (joinsBoard || (kept.length > 0 && hasTodo)) && !submitting;

  const addColumn = () => {
    const name = newColumn.trim();
    if (!name) return;
    if (rows.some((r) => r.name.trim().toLowerCase() === name.toLowerCase())) {
      toast.error(`Column "${name}" is already in the list`);
      return;
    }
    // New columns go before Done, so the board still ends with its done columns.
    setRows((prev) => {
      const firstDone = prev.findIndex((r) => r.columnKind === "done");
      const row: ColumnRow = { name, columnKind: "active", key: nextKey(), keep: true };
      return firstDone < 0 ? [...prev, row] : [...prev.slice(0, firstDone), row, ...prev.slice(firstDone)];
    });
    setNewColumn("");
  };

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onSubmit({
        targetOrgId,
        columns: kept.map(({ name, columnKind }) => ({ name: name.trim(), columnKind })),
        onHold,
        waitingNote: waitingNote.trim() || null,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Handshake className="h-5 w-5" />
          {mode === "continue" ? "Continue as a new collaboration" : "Collaborate"}
        </DialogTitle>
        <DialogDescription className="flex gap-2 text-left">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{infoText}</span>
        </DialogDescription>
      </DialogHeader>

      <div className="max-h-[60vh] space-y-4 overflow-y-auto py-1">
        <div className="space-y-1.5">
          <label htmlFor="collaborate-partner" className="text-xs font-medium">
            Partner organization
          </label>
          {candidateOrgs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No partner is available for this task. Partners come from your collaborator circle; invite one by
              email first.
            </p>
          ) : (
            <select
              id="collaborate-partner"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
              value={targetOrgId}
              onChange={(e) => setTargetOrgId(e.target.value)}
            >
              <option value="">Select an organization...</option>
              {candidateOrgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {joinsBoard ? (
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground" data-testid="collaborate-joins-board">
            This task goes on the board you already share with <strong className="text-foreground">{partnerName}</strong>, in
            its first To Do column. That board&apos;s columns are used.
          </p>
        ) : (
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium">Columns for this collaboration</legend>
          <p className="text-[11px] text-muted-foreground">
            Keep the columns you need, rename them, or add new ones. Either organization can add more later.
          </p>
          <ul className="space-y-1.5">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center gap-2">
                <Checkbox
                  checked={row.keep}
                  onCheckedChange={(v) =>
                    setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, keep: v === true } : r)))
                  }
                  aria-label={`Keep column ${row.name}`}
                />
                <Input
                  value={row.name}
                  maxLength={80}
                  disabled={!row.keep}
                  onChange={(e) =>
                    setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, name: e.target.value } : r)))
                  }
                  className="h-8 text-sm"
                  aria-label="Column name"
                />
                <span className="w-20 shrink-0 text-[11px] text-muted-foreground">{KIND_LABEL[row.columnKind]}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <Input
              value={newColumn}
              maxLength={80}
              onChange={(e) => setNewColumn(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addColumn();
                }
              }}
              placeholder="New column, e.g. Billing"
              className="h-8 text-sm"
              aria-label="New column name"
            />
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1" onClick={addColumn}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </div>
          {!hasTodo && (
            <p className="flex items-center gap-1 text-[11px] text-destructive">
              <X className="h-3 w-3" />
              Keep a To Do column: the collaboration starts there.
            </p>
          )}
        </fieldset>
        )}

        <div className="space-y-2 rounded-md border border-border/60 p-3">
          <label className="flex items-center justify-between gap-3 text-xs font-medium">
            <span>
              Put on hold
              <span className="block font-normal text-muted-foreground">
                Prepare it now and start it later. The partner is not told until you start it.
              </span>
            </span>
            <Switch checked={onHold} onCheckedChange={setOnHold} aria-label="Put on hold" />
          </label>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="collaborate-waiting" className="text-xs font-medium">
            Waiting on (optional)
          </label>
          <Textarea
            id="collaborate-waiting"
            value={waitingNote}
            onChange={(e) => setWaitingNote(e.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="e.g. Waiting for materials from another partner, expected 15 Nov"
          />
          <p className="text-[11px] text-muted-foreground">
            The partner sees this on their task. Clear it when they can go ahead. You choose what it says.
          </p>
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={submitting}>
          Cancel
        </Button>
        <Button size="sm" onClick={submit} disabled={!canSubmit}>
          {submitting ? "Creating..." : onHold ? "Create on hold" : "Collaborate"}
        </Button>
      </DialogFooter>
    </>
  );
}
