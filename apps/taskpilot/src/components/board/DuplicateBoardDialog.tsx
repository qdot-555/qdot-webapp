"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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

/** Warn when duplicating many tasks at once (board or column). */
export const LARGE_DUPLICATE_TASK_WARNING_THRESHOLD = 40;

function defaultBoardCopyName(boardName: string): string {
  return `${boardName} (Copy)`;
}

export function DuplicateBoardDialog({
  open,
  onOpenChange,
  boardId,
  boardName,
  taskCount,
  onSuccess,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly boardId: string;
  readonly boardName: string;
  readonly taskCount?: number;
  readonly onSuccess?: (newBoardId: string) => void;
}) {
  const router = useRouter();
  const [boardCopyName, setBoardCopyName] = useState(() => defaultBoardCopyName(boardName));
  const [includeTasks, setIncludeTasks] = useState(true);
  const [loading, setLoading] = useState(false);

  // Reset the form during render when the dialog opens (or the board is renamed while open).
  const [shownFor, setShownFor] = useState({ open, boardName });
  if (shownFor.open !== open || shownFor.boardName !== boardName) {
    setShownFor({ open, boardName });
    if (open) {
      setBoardCopyName(defaultBoardCopyName(boardName));
      setIncludeTasks(true);
    }
  }

  const isLargeInclude =
    includeTasks &&
    taskCount != null &&
    taskCount >= LARGE_DUPLICATE_TASK_WARNING_THRESHOLD;

  async function handleDuplicate() {
    const name = boardCopyName.trim();
    if (!name) {
      toast.error("Enter a board name");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(API.BOARD_CLONE(boardId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeTasks, name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to duplicate board");
      toast.success("Board duplicated");
      onOpenChange(false);
      onSuccess?.(data.boardId);
      router.push(`/board/${data.boardId}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to duplicate board");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <DialogContent
        showCloseButton={!loading}
        onInteractOutside={(e) => loading && e.preventDefault()}
        onEscapeKeyDown={(e) => loading && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Duplicate board</DialogTitle>
          <DialogDescription className="line-clamp-none">
            Create a copy of <strong>{boardName}</strong> in this workspace. Columns, move rules, and
            board labels are always copied.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="dup-board-name">New board name</Label>
            <Input
              id="dup-board-name"
              value={boardCopyName}
              onChange={(e) => setBoardCopyName(e.target.value)}
              placeholder={defaultBoardCopyName(boardName)}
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
                Copies task titles, descriptions, assignees, due dates, labels, customers, estimates,
                and recurrence. Tasks start fresh: conversation, activity history, and worklogs are not
                copied. Uncheck for structure only.
              </span>
            </span>
          </label>
          {isLargeInclude ? (
            <p className="text-xs text-amber-700 dark:text-amber-400/90 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2">
              This board has about {taskCount} tasks. Duplicating with tasks may take a moment.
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
            disabled={!boardCopyName.trim()}
            onClick={() => void handleDuplicate()}
          >
            Duplicate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
