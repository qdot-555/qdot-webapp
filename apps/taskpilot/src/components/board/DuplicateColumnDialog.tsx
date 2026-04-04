"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { API } from "@/lib/api-paths";
import { toast } from "sonner";
import { LARGE_DUPLICATE_TASK_WARNING_THRESHOLD } from "@/components/board/DuplicateBoardDialog";
import type { ColumnDTO } from "@/components/board/board-types";

function defaultColumnCopyName(columnName: string): string {
  return `${columnName} (Copy)`;
}

export function DuplicateColumnDialog({
  open,
  onOpenChange,
  boardId,
  columnId,
  columnName,
  taskCountInColumn,
  onSuccess,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly boardId: string;
  readonly columnId: string;
  readonly columnName: string;
  readonly taskCountInColumn: number;
  readonly onSuccess?: (result: { columnId: string; column: ColumnDTO }) => void;
}) {
  const [columnCopyName, setColumnCopyName] = useState(() => defaultColumnCopyName(columnName));
  const [includeTasks, setIncludeTasks] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setColumnCopyName(defaultColumnCopyName(columnName));
      setIncludeTasks(true);
    }
  }, [open, columnName]);

  const isLargeInclude =
    includeTasks && taskCountInColumn >= LARGE_DUPLICATE_TASK_WARNING_THRESHOLD;

  async function handleDuplicate() {
    const name = columnCopyName.trim();
    if (!name) {
      toast.error("Enter a column name");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(API.COLUMN_CLONE(boardId, columnId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeTasks, name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to duplicate column");
      toast.success("Column duplicated");
      onOpenChange(false);
      onSuccess?.({ columnId: data.columnId, column: data.column as ColumnDTO });
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to duplicate column");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={!loading}>
        <DialogHeader>
          <DialogTitle>Duplicate column</DialogTitle>
          <DialogDescription className="line-clamp-none">
            Create a copy of <strong>{columnName}</strong> on this board. Move rules involving this
            column are copied for the new column.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="dup-col-name">New column name</Label>
            <Input
              id="dup-col-name"
              value={columnCopyName}
              onChange={(e) => setColumnCopyName(e.target.value)}
              placeholder={defaultColumnCopyName(columnName)}
              maxLength={100}
              autoComplete="off"
              disabled={loading}
            />
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
            <Checkbox
              checked={includeTasks}
              onCheckedChange={(v) => v !== "indeterminate" && setIncludeTasks(v === true)}
              className="mt-0.5"
              disabled={loading}
            />
            <span>
              <span className="font-medium">Include tasks</span>
              <span className="block text-muted-foreground text-xs mt-0.5">
                Same as board duplicate: descriptions, assignees, comments, and labels. Delegation and
                description history are not copied. Uncheck for an empty column with the same rules.
              </span>
            </span>
          </label>
          {isLargeInclude ? (
            <p className="text-xs text-amber-700 dark:text-amber-400/90 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2">
              This column has about {taskCountInColumn} tasks. Duplicating with tasks may take a moment.
            </p>
          ) : null}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" disabled={loading} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={loading}
            loadingText="Duplicating…"
            disabled={!columnCopyName.trim()}
            onClick={() => void handleDuplicate()}
          >
            Duplicate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
